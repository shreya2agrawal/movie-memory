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

export type SetFavoriteMovieResult = "saved" | "unchanged" | "conflict";

// Sets the movie only if none is set yet, so repeated or simultaneous
// onboarding submissions can't overwrite it.
export async function setFavoriteMovieOnce(
    userId: string,
    movieTitle: string,
): Promise<SetFavoriteMovieResult> {
    const { count } = await prisma.user.updateMany({
        where: { id: userId, favoriteMovie: null },
        data: { favoriteMovie: movieTitle },
    });

    if (count === 1) {
        return "saved";
    }

    // Nothing was updated, so a movie is already set. Resubmitting the same
    // title is a harmless retry; a different title is a conflict.
    const currentMovie = await getFavoriteMovie(userId);
    return currentMovie === movieTitle ? "unchanged" : "conflict";
}
