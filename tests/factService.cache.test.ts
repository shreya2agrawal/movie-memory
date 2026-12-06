import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { CACHE_TTL_MS, getOrCreateFact } from "@/services/factService";
import { createUser, fakeDependencies, resetDatabase } from "./helpers";

describe("60-second fact cache", () => {
    beforeEach(resetDatabase);
    afterAll(() => prisma.$disconnect());

    it("generates and saves a fact when none exists", async () => {
        const user = await createUser();
        const { dependencies, generateFact } = fakeDependencies(new Date());

        const result = await getOrCreateFact(
            user.id,
            "Inception",
            dependencies,
        );

        expect(result.status).toBe("generated");
        expect(generateFact).toHaveBeenCalledTimes(1);
        expect(generateFact).toHaveBeenCalledWith("Inception");
        expect(await prisma.fact.count({ where: { userId: user.id } })).toBe(1);
    });

    it("reuses a fact that is 59 seconds old", async () => {
        const user = await createUser();
        const now = new Date();
        await prisma.fact.create({
            data: {
                userId: user.id,
                movieTitle: "Inception",
                content: "An older fact.",
                createdAt: new Date(now.getTime() - (CACHE_TTL_MS - 1_000)),
            },
        });
        const { dependencies, generateFact } = fakeDependencies(now);

        const result = await getOrCreateFact(
            user.id,
            "Inception",
            dependencies,
        );

        expect(result.status).toBe("fresh");
        expect(result.status === "fresh" && result.fact.content).toBe(
            "An older fact.",
        );
        expect(generateFact).not.toHaveBeenCalled();
        expect(await prisma.fact.count({ where: { userId: user.id } })).toBe(1);
    });

    it("regenerates when the latest fact is exactly 60 seconds old", async () => {
        const user = await createUser();
        const now = new Date();
        await prisma.fact.create({
            data: {
                userId: user.id,
                movieTitle: "Inception",
                content: "An older fact.",
                createdAt: new Date(now.getTime() - CACHE_TTL_MS),
            },
        });
        const { dependencies, generateFact } = fakeDependencies(now);

        const result = await getOrCreateFact(
            user.id,
            "Inception",
            dependencies,
        );

        expect(result.status).toBe("generated");
        expect(generateFact).toHaveBeenCalledTimes(1);
        expect(await prisma.fact.count({ where: { userId: user.id } })).toBe(2);
    });
});
