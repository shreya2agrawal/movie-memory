import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import {
    GENERATION_LOCK_TTL_MS,
    getOrCreateFact,
    releaseGenerationLock,
    saveFactAndReleaseLock,
    tryAcquireGenerationLock,
} from "@/services/factService";
import { createUser, fakeDependencies, resetDatabase } from "./helpers";

function expectToken(token: string | null): string {
    if (!token) {
        throw new Error("Expected to acquire the generation lock");
    }
    return token;
}

describe("generation lock and concurrency", () => {
    beforeEach(resetDatabase);
    afterAll(() => prisma.$disconnect());

    it("calls OpenAI once for three simultaneous requests", async () => {
        const user = await createUser();
        const { dependencies, generateFact } = fakeDependencies(new Date());
        // Slow enough that the other two requests arrive mid-generation.
        generateFact.mockImplementation(async () => {
            await new Promise((resolve) => setTimeout(resolve, 200));
            return "The one and only fact.";
        });

        const results = await Promise.all([
            getOrCreateFact(user.id, "Inception", dependencies),
            getOrCreateFact(user.id, "Inception", dependencies),
            getOrCreateFact(user.id, "Inception", dependencies),
        ]);

        const statuses = results.map((r) => r.status);
        expect(statuses.filter((s) => s === "generated")).toHaveLength(1);
        expect(statuses.filter((s) => s === "in_progress" || s === "fresh")).toHaveLength(2);
        expect(generateFact).toHaveBeenCalledTimes(1);
        expect(await prisma.fact.count({ where: { userId: user.id } })).toBe(1);
    });

    it("blocks an expired owner from saving or releasing the new owner's lock", async () => {
        const user = await createUser();
        const start = new Date();
        const tokenA = expectToken(
            await tryAcquireGenerationLock(user.id, start),
        );

        const afterExpiry = new Date(
            start.getTime() + GENERATION_LOCK_TTL_MS + 1,
        );
        const tokenB = expectToken(
            await tryAcquireGenerationLock(user.id, afterExpiry),
        );

        // "A" finishes late.
        expect(
            await saveFactAndReleaseLock(
                user.id,
                tokenA,
                "Inception",
                "A's late fact",
            ),
        ).toBeNull();
        await releaseGenerationLock(user.id, tokenA);

        const afterA = await prisma.user.findUniqueOrThrow({
            where: { id: user.id },
        });
        expect(afterA.generationLockToken).toBe(tokenB);
        expect(await prisma.fact.count({ where: { userId: user.id } })).toBe(0);

        expect(
            await saveFactAndReleaseLock(
                user.id,
                tokenB,
                "Inception",
                "B's fact",
            ),
        ).not.toBeNull();
        expect(await prisma.fact.count({ where: { userId: user.id } })).toBe(1);
    });

    it("allows taking the lock exactly at expiry, not before", async () => {
        const user = await createUser();
        const start = new Date();
        expectToken(await tryAcquireGenerationLock(user.id, start));

        const justBefore = new Date(
            start.getTime() + GENERATION_LOCK_TTL_MS - 1,
        );
        expect(await tryAcquireGenerationLock(user.id, justBefore)).toBeNull();

        const atExpiry = new Date(start.getTime() + GENERATION_LOCK_TTL_MS);
        expect(await tryAcquireGenerationLock(user.id, atExpiry)).not
            .toBeNull();
    });
});
