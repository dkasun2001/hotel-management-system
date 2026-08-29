import path from "path";
import dotenv from "dotenv";
import { defineConfig, devices } from "@playwright/test";

// Load the dedicated test environment (separate DATABASE_URL from .env) so
// the app server spawned below — and anything it does to the database —
// never touches dev/prod data.
dotenv.config({ path: path.resolve(__dirname, ".env.test") });

const PORT = process.env.PLAYWRIGHT_TEST_BASE_URL?.match(/:(\d+)/)?.[1] ?? "3100";
const baseURL = process.env.PLAYWRIGHT_TEST_BASE_URL ?? `http://localhost:${PORT}`;

export default defineConfig({
  testDir: "./e2e",
  globalSetup: "./e2e/global-setup.ts",
  // Each test hits a single shared Next.js dev server (Turbopack). It
  // struggles under concurrent load (cold route compiles, a small Prisma
  // connection pool) badly enough that 2 workers caused cascading
  // timeouts across unrelated tests — so this suite runs single-worker.
  timeout: 60_000,
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: 1,
  reporter: "html",

  use: {
    baseURL,
    trace: "on-first-retry",
  },

  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],

  webServer: {
    command: `npx next dev -p ${PORT}`,
    url: baseURL,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    env: {
      ...process.env,
      DATABASE_URL: process.env.DATABASE_URL ?? "",
      BETTER_AUTH_URL: baseURL,
    } as Record<string, string>,
  },
});
