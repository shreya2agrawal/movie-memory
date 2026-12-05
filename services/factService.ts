import "server-only";
import { prisma } from "@/lib/prisma";
import { randomUUID } from "node:crypto";
import { generateMovieFact } from "@/lib/openai";

export const CACHE_TTL_MS = 60_000;
export const GENERATION_LOCK_TTL_MS = 30_000;

export type StoredFact = {
    content: string;
    createdAt: Date;
};

// The newest fact for this user and movie. Null if no fact exists yet.
export async function getLatestFact(
    userId: string,
    movieTitle: string,
): Promise<StoredFact | null> {
    return prisma.fact.findFirst({
        where: { userId, movieTitle },
        orderBy: { createdAt: "desc" },
        select: { content: true, createdAt: true },
    });
}

// Fresh means fact was saved less than 60 seconds ago. Reading a fact does NOT extend this.
export function isFactFresh(fact: StoredFact, now: Date): boolean {
    return now.getTime() - fact.createdAt.getTime() < CACHE_TTL_MS;
}

// Returns a lock token if we got the lock, or null if someone else holds it.
export async function tryAcquireGenerationLock(
    userId: string,
    now: Date,
): Promise<string | null> {
    const lockToken = randomUUID();
    const { count } = await prisma.user.updateMany({
        where: {
            id: userId,
            OR: [
                { generationLockedUntil: null },
                { generationLockedUntil: { lt: now } },
            ],
        },
        data: {
            generationLockedUntil: new Date(
                now.getTime() + GENERATION_LOCK_TTL_MS,
            ),
            generationLockToken: lockToken,
        },
    });
    return count === 1 ? lockToken : null;
}

// Current lock owner can save fact. Returns null if lock lost while waiting on OpenAI: Fact unsaved.
export async function saveFactAndReleaseLock(
    userId: string,
    lockToken: string,
    movieTitle: string,
    content: string,
): Promise<StoredFact | null> {
    return prisma.$transaction(async (tx) => {
        const { count } = await tx.user.updateMany({
            where: { id: userId, generationLockToken: lockToken },
            data: { generationLockedUntil: null, generationLockToken: null },
        });
        if (count === 0) {
            return null;
        }
        return tx.fact.create({
            data: { userId, movieTitle, content },
            select: { content: true, createdAt: true },
        });
    });
}

// Release our lock. Does nothing if the lock was already released or taken over.
export async function releaseGenerationLock(
    userId: string,
    lockToken: string,
): Promise<void> {
    await prisma.user.updateMany({
        where: { id: userId, generationLockToken: lockToken },
        data: { generationLockedUntil: null, generationLockToken: null },
    });
}

export type FactStatus = {
    fact: StoredFact | null;
    inProgress: boolean;
};

// Reads the latest fact and the lock state from one consistent snapshot.
export async function getFactStatus(
    userId: string,
    movieTitle: string,
    now: Date,
): Promise<FactStatus> {
    const [user, fact] = await prisma.$transaction(
        [
            prisma.user.findUnique({
                where: { id: userId },
                select: { generationLockedUntil: true },
            }),
            prisma.fact.findFirst({
                where: { userId, movieTitle },
                orderBy: { createdAt: "desc" },
                select: { content: true, createdAt: true },
            }),
        ],
        { isolationLevel: "RepeatableRead" },
    );
    const inProgress = user?.generationLockedUntil != null &&
        user.generationLockedUntil > now;
    return { fact, inProgress };
}

export type FactResult =
    | { status: "fresh"; fact: StoredFact }
    | { status: "generated"; fact: StoredFact }
    | { status: "in_progress"; fact: StoredFact | null }
    | { status: "fallback"; fact: StoredFact }
    | { status: "unavailable" };

// Tests replace these with a fake OpenAI call and a controllable clock.
export type FactDependencies = {
    generateFact: (movieTitle: string) => Promise<string>;
    now: () => Date;
};

const defaultDependencies: FactDependencies = {
    generateFact: generateMovieFact,
    now: () => new Date(),
};

// Generates a new fact if none exists or the existing one is stale. Returns the fact and its status.
export async function getOrCreateFact(
    userId: string,
    movieTitle: string,
    dependencies: FactDependencies = defaultDependencies,
): Promise<FactResult> {
    const { generateFact, now } = dependencies;

    const latestFact = await getLatestFact(userId, movieTitle);
    if (latestFact && isFactFresh(latestFact, now())) {
        return { status: "fresh", fact: latestFact };
    }

    const lockToken = await tryAcquireGenerationLock(userId, now());
    if (!lockToken) {
        const currentFact = await getLatestFact(userId, movieTitle);
        if (currentFact && isFactFresh(currentFact, now())) {
            return { status: "fresh", fact: currentFact };
        }
        return { status: "in_progress", fact: currentFact };
    }

    try {
        const recheckedFact = await getLatestFact(userId, movieTitle);
        if (recheckedFact && isFactFresh(recheckedFact, now())) {
            return { status: "fresh", fact: recheckedFact };
        }

        let content: string;
        try {
            content = await generateFact(movieTitle);
        } catch (error) {
            console.error("Fact generation failed", error);
            return recheckedFact
                ? { status: "fallback", fact: recheckedFact }
                : { status: "unavailable" };
        }

        // Save if we still hold the lock.
        const savedFact = await saveFactAndReleaseLock(
            userId,
            lockToken,
            movieTitle,
            content,
        );
        if (savedFact) {
            return { status: "generated", fact: savedFact };
        }

        // Lock was lost while waiting on OpenAI. Discard fact, report current state.
        // No regeneration here: it would be an extra OpenAI call the lock exists to prevent.
        const status = await getFactStatus(userId, movieTitle, now());
        if (status.fact && isFactFresh(status.fact, now())) {
            return { status: "fresh", fact: status.fact };
        }
        if (status.inProgress) {
            return { status: "in_progress", fact: status.fact };
        }
        return status.fact
            ? { status: "fallback", fact: status.fact }
            : { status: "unavailable" };
    } finally {
        await releaseGenerationLock(userId, lockToken).catch((error) => {
            console.error("Failed to release generation lock", error);
        });
    }
}
