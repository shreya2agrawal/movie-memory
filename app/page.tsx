import { redirect } from "next/navigation";
import { auth, signIn } from "@/auth";
import { getFavoriteMovie } from "@/services/userService";

export default async function LandingPage() {
  const session = await auth();

  if (session) {
    const favoriteMovie = await getFavoriteMovie(session.user.id);
    redirect(favoriteMovie ? "/dashboard" : "/onboarding");
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-zinc-50 px-6">
      <div className="w-full max-w-md text-center">
        <p className="text-sm font-semibold uppercase tracking-widest text-zinc-500">
          Movie Memory
        </p>
        <h1 className="mt-4 text-4xl font-bold tracking-tight text-zinc-900">
          Learn more about your favorite film
        </h1>
        <p className="mt-4 text-zinc-600">
          Sign in, tell us your favorite movie, and get a fresh fun fact about
          it.
        </p>
        <form
          className="mt-10"
          action={async () => {
            "use server";
            await signIn("google", { redirectTo: "/" });
          }}
        >
          <button
            type="submit"
            className="w-full rounded-lg bg-zinc-900 px-6 py-3 font-medium text-white transition hover:bg-zinc-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-900"
          >
            Sign in with Google
          </button>
        </form>
      </div>
    </main>
  );
}
