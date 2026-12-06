import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { createUser, resetDatabase } from "./helpers";

// Replace Auth.js and Next's redirect before the pages are imported.
// The real redirect() also works by throwing, so a throwing mock behaves the same way.
const { authMock, redirectMock } = vi.hoisted(() => ({
    authMock: vi.fn(),
    redirectMock: vi.fn((url: string) => {
        throw new Error(`REDIRECT:${url}`);
    }),
}));
vi.mock(
    "@/auth",
    () => ({ auth: authMock, signIn: vi.fn(), signOut: vi.fn() }),
);
vi.mock(
    "next/navigation",
    () => ({ redirect: redirectMock, useRouter: vi.fn() }),
);

import LandingPage from "@/app/page";
import OnboardingPage from "@/app/onboarding/page";
import DashboardPage from "@/app/dashboard/page";

function signInAs(user: { id: string; email: string }) {
    authMock.mockResolvedValue({
        user: { id: user.id, name: null, email: user.email, image: null },
        expires: new Date(Date.now() + 60_000).toISOString(),
    });
}

function signOut() {
    authMock.mockResolvedValue(null);
}

async function userWithoutMovie() {
    return prisma.user.create({ data: { email: "new@example.com" } });
}

describe("page redirects", () => {
    beforeEach(async () => {
        await resetDatabase();
        authMock.mockReset();
        redirectMock.mockClear();
    });
    afterAll(() => prisma.$disconnect());

    it("sends a returning user from / to the dashboard", async () => {
        signInAs(await createUser());
        await expect(LandingPage()).rejects.toThrow("REDIRECT:/dashboard");
    });

    it("sends a first-time user from / to onboarding", async () => {
        signInAs(await userWithoutMovie());
        await expect(LandingPage()).rejects.toThrow("REDIRECT:/onboarding");
    });

    it("sends a signed-out user from /onboarding to /", async () => {
        signOut();
        await expect(OnboardingPage()).rejects.toThrow("REDIRECT:/");
    });

    it("sends a user who already has a movie from /onboarding to the dashboard", async () => {
        signInAs(await createUser());
        await expect(OnboardingPage()).rejects.toThrow("REDIRECT:/dashboard");
    });

    it("sends a signed-out user from /dashboard to /", async () => {
        signOut();
        await expect(DashboardPage()).rejects.toThrow("REDIRECT:/");
    });

    it("sends a user without a movie from /dashboard to onboarding", async () => {
        signInAs(await userWithoutMovie());
        await expect(DashboardPage()).rejects.toThrow("REDIRECT:/onboarding");
    });
});
