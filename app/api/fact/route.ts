import { auth } from "@/auth";
import { isSameOrigin, jsonError, jsonOk } from "@/lib/http";
import { getFactStatus, getOrCreateFact } from "@/services/factService";
import type { StoredFact } from "@/services/factService";
import { getFavoriteMovie } from "@/services/userService";

// The JSON shape every fact response uses.
function factBody(
    fact: StoredFact | null,
    inProgress: boolean,
    fallback: boolean,
) {
    return {
        fact: fact
            ? {
                content: fact.content,
                generatedAt: fact.createdAt.toISOString(),
            }
            : null,
        inProgress,
        fallback,
    };
}

export async function POST(request: Request) {
    if (!isSameOrigin(request)) {
        return jsonError(
            403,
            "FORBIDDEN_ORIGIN",
            "Cross-origin requests are not allowed.",
        );
    }

    try {
        const session = await auth();
        if (!session) {
            return jsonError(
                401,
                "UNAUTHORIZED",
                "Please sign in to continue.",
            );
        }

        const movieTitle = await getFavoriteMovie(session.user.id);
        if (!movieTitle) {
            return jsonError(
                409,
                "FAVORITE_MOVIE_NOT_SET",
                "Please set your favorite movie first.",
            );
        }

        const result = await getOrCreateFact(session.user.id, movieTitle);
        switch (result.status) {
            case "fresh":
            case "generated":
                return jsonOk(factBody(result.fact, false, false));
            case "in_progress":
                return result.fact
                    ? jsonOk(factBody(result.fact, true, false))
                    : jsonOk(factBody(null, true, false), 202);
            case "fallback":
                return jsonOk(factBody(result.fact, false, true));
            case "unavailable":
                return jsonError(
                    503,
                    "FACT_UNAVAILABLE",
                    "We couldn't get a fun fact right now. Please try again in a moment.",
                );
        }
    } catch (error) {
        console.error("POST /api/fact failed", error);
        return jsonError(
            500,
            "INTERNAL_SERVER_ERROR",
            "Something went wrong. Please try again.",
        );
    }
}

// Read-only: returns the latest fact and whether a generation is running. Never calls OpenAI.
export async function GET() {
    try {
        const session = await auth();
        if (!session) {
            return jsonError(
                401,
                "UNAUTHORIZED",
                "Please sign in to continue.",
            );
        }

        const movieTitle = await getFavoriteMovie(session.user.id);
        if (!movieTitle) {
            return jsonError(
                409,
                "FAVORITE_MOVIE_NOT_SET",
                "Please set your favorite movie first.",
            );
        }

        const status = await getFactStatus(
            session.user.id,
            movieTitle,
            new Date(),
        );
        return jsonOk(factBody(status.fact, status.inProgress, false));
    } catch (error) {
        console.error("GET /api/fact failed", error);
        return jsonError(
            500,
            "INTERNAL_SERVER_ERROR",
            "Something went wrong. Please try again.",
        );
    }
}
