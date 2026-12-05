"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import { useRouter } from "next/navigation";
import { MOVIE_TITLE_MAX_LENGTH } from "@/lib/validation";

export default function MovieForm() {
    const router = useRouter();
    const [movie, setMovie] = useState("");
    const [error, setError] = useState<string | null>(null);
    const [isSubmitting, setIsSubmitting] = useState(false);

    async function handleSubmit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        setError(null);
        setIsSubmitting(true);

        try {
            const response = await fetch("/api/me/movie", {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ movie }),
            });

            // Saved: onboarding is done.
            if (response.ok) {
                router.replace("/dashboard");
                return;
            }

            if (response.status === 401) {
                router.replace("/");
                return;
            }

            const body = await response.json().catch(() => null);

            // A movie was already set (e.g. from another tab), so onboarding is done.
            if (response.status === 409 && body?.error?.code === "MOVIE_ALREADY_SET") {
                router.replace("/dashboard");
                return;
            }

            setError(
                body?.error?.message ??
                    "Something went wrong. Please try again.",
            );
        } catch {
            setError(
                "Could not reach the server. Please check your connection and try again.",
            );
        } finally {
            setIsSubmitting(false);
        }
    }

    return (
        <form onSubmit={handleSubmit} className="mt-8 space-y-4">
            <label
                htmlFor="movie"
                className="block text-sm font-medium text-zinc-700"
            >
                Favorite movie
            </label>
            <input
                id="movie"
                name="movie"
                type="text"
                value={movie}
                onChange={(event) => setMovie(event.target.value)}
                maxLength={MOVIE_TITLE_MAX_LENGTH}
                placeholder="e.g. Interstellar"
                autoComplete="off"
                aria-invalid={error !== null}
                aria-describedby={error ? "movie-error" : undefined}
                className="w-full rounded-lg border border-zinc-300 bg-white px-4 py-3 text-zinc-900 focus:border-zinc-900 focus:outline-none"
            />
            {error && (
                <p
                    id="movie-error"
                    role="alert"
                    className="text-sm text-red-600"
                >
                    {error}
                </p>
            )}
            <button
                type="submit"
                disabled={isSubmitting}
                className="w-full rounded-lg bg-zinc-900 px-6 py-3 font-medium text-white transition hover:bg-zinc-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
                {isSubmitting ? "Saving..." : "Continue"}
            </button>
        </form>
    );
}
