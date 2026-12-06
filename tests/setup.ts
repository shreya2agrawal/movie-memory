import { config } from "dotenv";

// Load the test database URL, overriding anything already set in the shell.
config({ path: ".env.test", override: true });

// Safety net: tests delete rows, so refuse to run against anything but a test database.
if (!process.env.DATABASE_URL?.includes("_test")) {
    throw new Error("Tests must run against a test database (DATABASE_URL must contain '_test').");
}