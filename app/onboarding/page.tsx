import {redirect} from "next/navigation";
import {auth} from "@/auth";
import MovieForm from "@/components/MovieForm";
import {getFavoriteMovie} from "@/services/userService";

export default async function OnboardingPage() {
    const session = await auth();
    if (!session) {
        redirect("/");
    }

    // Onboarding happens once. Users who already have a movie go to the dashboard.
    const favoriteMovie = await getFavoriteMovie(session.user.id);
    if (favoriteMovie) {
        redirect("/dashboard");
    }
    return (
        <main className="flex min-h-screen items-center justify-center bg-zinc-50 px-6">
            <div className="w-full max-w-md">
                <p className="text-sm font-semibold uppercase tracking-widest text-zinc-500">
                    Movie Memory
                </p>
                <h1 className="mt-4 text-3xl font-bold tracking-tight text-zinc-900">
                    What&apos;s your favorite movie?
                </h1>
                <p className="mt-2 text-zinc-600">
                    We&apos;ll use it to find fun facts about it for you.
                </p>
                <MovieForm />
            </div>
        </main>
    );
}