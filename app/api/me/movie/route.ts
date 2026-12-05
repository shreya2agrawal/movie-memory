import { auth } from "@/auth";
import { isJsonContentType, isSameOrigin, jsonError, jsonOk } from "@/lib/http";
import { validateMovieTitle } from "@/lib/validation";
import { setFavoriteMovieOnce } from "@/services/userService";

export async function PUT(request: Request) {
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

        if (
            !isJsonContentType(request)
        ) {
            return jsonError(
                400,
                "INVALID_CONTENT_TYPE",
                "Request body must be JSON.",
            );
        }

        let body: unknown;
        try {
            body = await request.json();
        } catch {
            return jsonError(
                400,
                "INVALID_JSON",
                "Request body must be valid JSON.",
            );
        }

        const movie =
            typeof body === "object" && body !== null && "movie" in body
                ? body.movie
                : undefined;

        const result = validateMovieTitle(movie);
        if (!result.ok) {
            return jsonError(400, "INVALID_MOVIE_TITLE", result.message);
        }

        const setResult = await setFavoriteMovieOnce(
            session.user.id,
            result.value,
        );
        if (setResult === "conflict") {
            return jsonError(
                409,
                "MOVIE_ALREADY_SET",
                "Your favorite movie is already set.",
            );
        }
        return jsonOk({ favoriteMovie: result.value });
    } catch (error) {
        console.error("PUT /api/me/movie failed", error);
        return jsonError(
            500,
            "INTERNAL_SERVER_ERROR",
            "Something went wrong. Please try again.",
        );
    }
}
