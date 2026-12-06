import { vi } from "vitest";
import { prisma } from "@/lib/prisma";
import type { FactDependencies } from "@/services/factService";

// Cascades to accounts, sessions, and facts.
export async function resetDatabase(): Promise<void> {
    await prisma.user.deleteMany();
}

export async function createUser(
    email = "a@example.com",
    favoriteMovie = "Inception",
) {
    return prisma.user.create({ data: { email, favoriteMovie } });
}

// Fake OpenAI call + fixed clock.
export function fakeDependencies(now: Date, factText = "A fresh fact.") {
    const generateFact = vi
        .fn<(movieTitle: string) => Promise<string>>()
        .mockResolvedValue(factText);
    const dependencies: FactDependencies = { generateFact, now: () => now };
    return { dependencies, generateFact };
}
