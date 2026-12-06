import { afterAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";

describe("test setup", () => {
    afterAll(async () => {
        await prisma.$disconnect();
    });

    it("connects to the test database, not the dev database", async () => {
        const [row] = await prisma.$queryRaw<{ current_database: string }[]>`
            SELECT current_database()
        `;
        expect(row.current_database).toBe("movie_memory_test");
    });
});