import "server-only";
import { prisma } from "@/lib/prisma";

// Null means onboarding isn't complete
export async function getFavoriteMovie(userId: string): Promise<string | null> {
    const user = await prisma.user.findUnique({
        where: { id: userId },
        select: { favoriteMovie: true },
    });
    return user?.favoriteMovie ?? null;
}
