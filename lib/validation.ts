export const MOVIE_TITLE_MAX_LENGTH = 100;

export type MovieTitleResult =
    | { ok: true; value: string }
    | { ok: false; message: string };

// Trim the ends and replace multiple spaces with a single space
export function normalizeMovieTitle(input: string): string {
    return input.trim().replace(/\s+/g, " ");
}

// Validate after normalizing. Title with only spaces is considered empty.
// Invalid if it exceeds the max length or empty
export function validateMovieTitle(input: unknown): MovieTitleResult {
    if (typeof input !== "string") {
        return { ok: false, message: "Please enter a movie title." };
    }

    const normalizedTitle = normalizeMovieTitle(input);

    if (normalizedTitle.length === 0) {
        return { ok: false, message: "Please enter a movie title." };
    }

    if (normalizedTitle.length > MOVIE_TITLE_MAX_LENGTH) {
        return {
            ok: false,
            message:
                `Movie title must be at most ${MOVIE_TITLE_MAX_LENGTH} characters.`,
        };
    }

    return { ok: true, value: normalizedTitle };
}
