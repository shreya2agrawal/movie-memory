"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

type FactData = { content: string; generatedAt: string };
type FactPayload = {
    fact: FactData | null;
    inProgress: boolean;
    fallback: boolean;
};
type ApiBody = { data?: FactPayload; error?: { message?: string } } | null;

type FactState =
    | { kind: "loading" }
    | { kind: "ready"; fact: FactData; note: string | null }
    | { kind: "error"; message: string };

const POLL_INTERVAL_MS = 2_000; // 2 seconds
const POLL_TIMEOUT_MS = 20_000; // 20 seconds
const POST_TIMEOUT_MS = 30_000; // 30 seconds
const GENERIC_ERROR =
    "We couldn't get a fun fact right now. Please try again in a moment.";

// Waits, but stops early if the request is cancelled (e.g. the user leaves the page).
function wait(ms: number, signal: AbortSignal): Promise<void> {
    return new Promise((resolve, reject) => {
        if (signal.aborted) {
            reject(signal.reason);
            return;
        }
        const onAbort = () => {
            clearTimeout(timer);
            reject(signal.reason);
        };
        const timer = setTimeout(() => {
            signal.removeEventListener("abort", onAbort);
            resolve();
        }, ms);
        signal.addEventListener("abort", onAbort, { once: true });
    });
}

type PollResult =
    | { kind: "fact"; payload: FactPayload }
    | { kind: "redirect"; to: "/" | "/onboarding" }
    | { kind: "failed" };

// After a 202: polls the read-only GET until a fact appears, generation stops, or 20s pass.
async function pollForFact(signal: AbortSignal): Promise<PollResult> {
    const pollSignal = AbortSignal.any([
        signal,
        AbortSignal.timeout(POLL_TIMEOUT_MS),
    ]);
    try {
        while (true) {
            await wait(POLL_INTERVAL_MS, pollSignal);
            const response = await fetch("/api/fact", { signal: pollSignal });
            if (response.status === 401) {
                return { kind: "redirect", to: "/" };
            }
            if (response.status === 409) {
                return { kind: "redirect", to: "/onboarding" };
            }
            if (!response.ok) {
                return { kind: "failed" };
            }
            const body: ApiBody = await response.json();
            const payload = body?.data;
            if (payload?.fact) {
                return { kind: "fact", payload };
            }
            if (!payload?.inProgress) {
                return { kind: "failed" };
            }
        }
    } catch (error) {
        if (signal.aborted) {
            throw error; // the component unmounted; the caller ignores this
        }
        return { kind: "failed" }; // the 20-second limit was reached
    }
}

function noteFor(payload: FactPayload): string | null {
    if (payload.fallback) {
        return "We couldn't get a new fact right now, so here's your most recent one.";
    }
    if (payload.inProgress) {
        return "A new fact is on its way. Here's your most recent one for now.";
    }
    return null;
}

export default function MovieFact() {
    const router = useRouter();
    const [state, setState] = useState<FactState>({ kind: "loading" });
    const [attempt, setAttempt] = useState(0);

    useEffect(() => {
        const controller = new AbortController();
        const { signal } = controller;

        async function loadFact() {
            try {
                const requestSignal = AbortSignal.any([
                    signal,
                    AbortSignal.timeout(POST_TIMEOUT_MS),
                ]);
                const response = await fetch("/api/fact", {
                    method: "POST",
                    signal: requestSignal,
                });
                if (response.status === 401) {
                    router.replace("/");
                    return;
                }
                if (response.status === 409) {
                    router.replace("/onboarding");
                    return;
                }
                let payload: FactPayload | null = null;
                if (response.status === 202) {
                    const poll = await pollForFact(signal);
                    if (poll.kind === "redirect") {
                        router.replace(poll.to);
                        return;
                    }
                    payload = poll.kind === "fact" ? poll.payload : null;
                } else {
                    const body: ApiBody = await response.json().catch(() =>
                        null
                    );
                    if (!response.ok) {
                        setState({
                            kind: "error",
                            message: body?.error?.message ?? GENERIC_ERROR,
                        });
                        return;
                    }
                    payload = body?.data ?? null;
                }

                if (payload?.fact) {
                    setState({
                        kind: "ready",
                        fact: payload.fact,
                        note: noteFor(payload),
                    });
                } else {
                    setState({ kind: "error", message: GENERIC_ERROR });
                }
            } catch {
                if (!signal.aborted) {
                    setState({ kind: "error", message: GENERIC_ERROR });
                }
            }
        }
        void loadFact();
        return () => controller.abort();
    }, [attempt, router]);

    function handleRetry() {
        setState({ kind: "loading" });
        setAttempt((n) => n + 1);
    }
    return (
        <section className="mt-8" aria-live="polite">
            <p className="text-sm font-medium text-zinc-500">Fun fact</p>

            {state.kind === "loading" && (
                <p className="mt-1 animate-pulse text-zinc-500">
                    Finding a fun fact...
                </p>
            )}

            {state.kind === "ready" && (
                <>
                    <p className="mt-1 text-zinc-900">{state.fact.content}</p>
                    {state.note && (
                        <p className="mt-2 text-sm text-zinc-500">
                            {state.note}
                        </p>
                    )}
                    <p className="mt-2 text-xs text-zinc-400">
                        Generated by AI. It may not always be accurate.
                    </p>
                </>
            )}

            {state.kind === "error" && (
                <div role="alert">
                    <p className="mt-1 text-sm text-red-600">{state.message}</p>
                    <button
                        type="button"
                        onClick={handleRetry}
                        className="mt-3 rounded-lg border border-zinc-300 px-4 py-2 text-sm font-medium text-zinc-900 transition hover:bg-zinc-100"
                    >
                        Try again
                    </button>
                </div>
            )}
        </section>
    );
}
