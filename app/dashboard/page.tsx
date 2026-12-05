import { redirect } from "next/navigation";
import { auth, signOut } from "@/auth";
import Avatar from "@/components/Avatar";
import { getFavoriteMovie } from "@/services/userService";
import MovieFact from "@/components/MovieFact";

export default async function DashboardPage() {
    const session = await auth();
    if (!session) {
        redirect("/");
    }

    const favoriteMovie = await getFavoriteMovie(session.user.id);
    if (!favoriteMovie) {
        redirect("/onboarding");
    }

    const { name, email, image } = session.user;
    // Google may not provide a name; fall back to the email so the heading is never empty.
    const displayName = name || email || "there";

    return (
        <main className="flex min-h-screen items-center justify-center bg-zinc-50 px-6">
            <div className="w-full max-w-md rounded-2xl bg-white p-8 shadow-sm ring-1 ring-zinc-200">
                <p className="text-sm font-semibold uppercase tracking-widest text-zinc-500">
                    Movie Memory
                </p>

                <div className="mt-6 flex items-center gap-4">
                    <Avatar name={name} email={email} image={image} />
                    <div className="min-w-0">
                        <h1 className="truncate text-xl font-bold text-zinc-900">{displayName}</h1>
                        {email && <p className="truncate text-sm text-zinc-600">{email}</p>}
                    </div>
                </div>

                <div className="mt-8">
                    <p className="text-sm font-medium text-zinc-500">Favorite movie</p>
                    <p className="mt-1 text-lg font-semibold text-zinc-900">{favoriteMovie}</p>
                </div>

                <MovieFact />

                <form
                    className="mt-8"
                    action={async () => {
                        "use server";
                        await signOut({ redirectTo: "/" });
                    }}
                >
                    <button
                        type="submit"
                        className="w-full rounded-lg border border-zinc-300 px-6 py-3 font-medium text-zinc-900 transition hover:bg-zinc-100"
                    >
                        Sign out
                    </button>
                </form>
            </div>
        </main>
    );
}