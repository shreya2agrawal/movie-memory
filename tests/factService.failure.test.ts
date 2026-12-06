import {
    afterAll,
    afterEach,
    beforeEach,
    describe,
    expect,
    it,
    vi,
} from "vitest";
import { prisma } from "@/lib/prisma";
import {
    CACHE_TTL_MS,
    GENERATION_FAILURE_COOLDOWN_MS,
    getOrCreateFact,
} from "@/services/factService";
import { createUser, fakeDependencies, resetDatabase } from "./helpers";

describe("OpenAI failure handling", () => {
    beforeEach(async () => {
        await resetDatabase();
        // The service logs failures; keep test output clean.
        vi.spyOn(console, "error").mockImplementation(() => {});
    });
    afterEach(() => vi.restoreAllMocks());
    afterAll(() => prisma.$disconnect());

    it("falls back to the most recent fact when OpenAI fails", async () => {
        const user = await createUser();
        const now = new Date();
        await prisma.fact.create({
            data: {
                userId: user.id,
                movieTitle: "Inception",
                content: "An older fact.",
                createdAt: new Date(now.getTime() - CACHE_TTL_MS * 2),
            },
        });
        const { dependencies, generateFact } = fakeDependencies(now);
        generateFact.mockRejectedValue(new Error("OpenAI is down"));

        const result = await getOrCreateFact(
            user.id,
            "Inception",
            dependencies,
        );

        expect(result.status).toBe("fallback");
        expect(result.status === "fallback" && result.fact.content).toBe(
            "An older fact.",
        );
        expect(generateFact).toHaveBeenCalledTimes(1);
        expect(await prisma.fact.count({ where: { userId: user.id } })).toBe(1);
    });

    it("returns unavailable when OpenAI fails and there is no fact", async () => {
        const user = await createUser();
        const { dependencies, generateFact } = fakeDependencies(new Date());
        generateFact.mockRejectedValue(new Error("OpenAI is down"));

        const result = await getOrCreateFact(
            user.id,
            "Inception",
            dependencies,
        );

        expect(result.status).toBe("unavailable");
        expect(await prisma.fact.count({ where: { userId: user.id } })).toBe(0);
    });

    it("releases the lock after a failure", async () => {
        const user = await createUser();
        const { dependencies, generateFact } = fakeDependencies(new Date());
        generateFact.mockRejectedValue(new Error("OpenAI is down"));

        await getOrCreateFact(user.id, "Inception", dependencies);

        const after = await prisma.user.findUniqueOrThrow({
            where: { id: user.id },
        });
        expect(after.generationLockToken).toBeNull();
        expect(after.generationLockedUntil).toBeNull();
    });

    it("reports in_progress when another request took over the lock and is still generating", async () => {
        const user = await createUser();
        const now = new Date();
        const { dependencies, generateFact } = fakeDependencies(now);
        generateFact.mockImplementation(async () => {
            // Another request takes over our lock while OpenAI is still working on ours.
            await prisma.user.update({
                where: { id: user.id },
                data: {
                    generationLockToken: "another-request",
                    generationLockedUntil: new Date(now.getTime() + 30_000),
                },
            });
            throw new Error("OpenAI is down");
        });

        const result = await getOrCreateFact(
            user.id,
            "Inception",
            dependencies,
        );

        expect(result.status).toBe("in_progress");
        const after = await prisma.user.findUniqueOrThrow({
            where: { id: user.id },
        });
        expect(after.generationLockToken).toBe("another-request");
    });

    it("skips OpenAI during the cooldown after a failure", async () => {
        const user = await createUser();
        const start = new Date();
        const { generateFact } = fakeDependencies(start);
        generateFact.mockRejectedValueOnce(new Error("OpenAI is down"));

        const first = await getOrCreateFact(user.id, "Inception", {
            generateFact,
            now: () => start,
        });
        const soon = new Date(
            start.getTime() + GENERATION_FAILURE_COOLDOWN_MS - 1_000,
        );
        const second = await getOrCreateFact(user.id, "Inception", {
            generateFact,
            now: () => soon,
        });

        expect(first.status).toBe("unavailable");
        expect(second.status).toBe("unavailable");
        expect(generateFact).toHaveBeenCalledTimes(1);
    });

    it("tries OpenAI again once the cooldown has passed", async () => {
        const user = await createUser();
        const start = new Date();
        const { generateFact } = fakeDependencies(start);
        generateFact.mockRejectedValueOnce(new Error("OpenAI is down"));

        await getOrCreateFact(user.id, "Inception", {
            generateFact,
            now: () => start,
        });
        const later = new Date(
            start.getTime() + GENERATION_FAILURE_COOLDOWN_MS + 1_000,
        );
        const result = await getOrCreateFact(user.id, "Inception", {
            generateFact,
            now: () => later,
        });

        expect(result.status).toBe("generated");
        expect(generateFact).toHaveBeenCalledTimes(2);
        const after = await prisma.user.findUniqueOrThrow({
            where: { id: user.id },
        });
        expect(after.generationFailedAt).toBeNull();
    });
});
