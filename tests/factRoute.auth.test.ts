import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { createUser, resetDatabase } from "./helpers";

// Replace Auth.js and OpenAI before the route is imported.
const { authMock, generateMock } = vi.hoisted(() => ({
    authMock: vi.fn(),
    generateMock: vi.fn(),
}));
vi.mock("@/auth", () => ({ auth: authMock }));
vi.mock("@/lib/openai", () => ({ generateMovieFact: generateMock }));

import { GET, POST } from "@/app/api/fact/route";

const BASE_URL = "http://localhost:3000/api/fact";

function signInAs(user: { id: string; email: string }) {
    authMock.mockResolvedValue({
        user: { id: user.id, name: null, email: user.email, image: null },
        expires: new Date(Date.now() + 60_000).toISOString(),
    });
}

function postRequest() {
    return new Request(BASE_URL, {
        method: "POST",
        headers: { Origin: "http://localhost:3000" },
    });
}

describe("fact API authorization", () => {
    beforeEach(async () => {
        await resetDatabase();
        authMock.mockReset();
        generateMock.mockReset();
        vi.spyOn(console, "error").mockImplementation(() => {});
    });
    afterAll(() => prisma.$disconnect());

    it("rejects signed-out requests with 401", async () => {
        authMock.mockResolvedValue(null);

        const post = await POST(postRequest());
        const get = await GET();

        expect(post.status).toBe(401);
        expect(get.status).toBe(401);
        expect(generateMock).not.toHaveBeenCalled();
    });

    it("never returns another user's facts", async () => {
        const alice = await createUser("alice@example.com", "Inception");
        const bob = await createUser("bob@example.com", "Inception");
        await prisma.fact.create({
            data: {
                userId: bob.id,
                movieTitle: "Inception",
                content: "Bob's private fact.",
            },
        });

        signInAs(alice);
        const response = await GET();
        const body = await response.json();

        expect(response.status).toBe(200);
        expect(body.data.fact).toBeNull();
        expect(JSON.stringify(body)).not.toContain("Bob's private fact.");
    });

    it("GET only reads and never calls OpenAI", async () => {
        const user = await createUser();
        await prisma.fact.create({
            data: {
                userId: user.id,
                movieTitle: "Inception",
                content: "A stale fact.",
                createdAt: new Date(Date.now() - 5 * 60_000),
            },
        });

        signInAs(user);
        const response = await GET();
        const body = await response.json();

        expect(response.status).toBe(200);
        expect(body.data.fact.content).toBe("A stale fact.");
        expect(generateMock).not.toHaveBeenCalled();
    });

    it("POST never reuses another user's cached fact", async () => {
        const alice = await createUser("alice@example.com", "Inception");
        const bob = await createUser("bob@example.com", "Inception");
        await prisma.fact.create({
            data: {
                userId: bob.id,
                movieTitle: "Inception",
                content: "Bob's private fact.",
            },
        });
        generateMock.mockResolvedValue("Alice's own fact.");

        signInAs(alice);
        const response = await POST(postRequest());
        const body = await response.json();

        expect(response.status).toBe(200);
        expect(body.data.fact.content).toBe("Alice's own fact.");
        expect(generateMock).toHaveBeenCalledTimes(1);
        expect(await prisma.fact.count({ where: { userId: alice.id } })).toBe(
            1,
        );
        const bobsFacts = await prisma.fact.findMany({
            where: { userId: bob.id },
            select: { content: true },
        });
        expect(bobsFacts).toEqual([{ content: "Bob's private fact." }]);
    });
});
