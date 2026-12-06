import { config } from "dotenv";

// Load the test database URL, overriding anything already set in the shell.
const result = config({ path: ".env.test", override: true });
if (result.error) {
    throw new Error("Could not load .env.test");
}

// Safety net: tests delete rows, so refuse to run against anything but a test database.
const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
    throw new Error("DATABASE_URL is not set in .env.test");
}

const databaseName = new URL(databaseUrl).pathname.slice(1);
if (databaseName !== "movie_memory_test") {
    throw new Error(
        `Tests must use the movie_memory_test database, not "${databaseName}".`,
    );
}
