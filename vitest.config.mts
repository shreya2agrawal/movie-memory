import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const root = fileURLToPath(new URL(".", import.meta.url));

export default defineConfig({
    resolve: {
        alias: [
            // "@/lib/prisma" → "<project root>/lib/prisma"
            { find: /^@\//, replacement: root },
            // Any import of "server-only" gets the empty stub instead
            { find: /^server-only$/, replacement: `${root}tests/serverOnlyStub.ts` },
        ],
    },
    test: {
        environment: "node",
        setupFiles: ["./tests/setup.ts"],
        // Test files share one database, so run them one at a time.
        fileParallelism: false,
    },
});