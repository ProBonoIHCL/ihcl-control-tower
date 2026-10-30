import { defineConfig, devices } from "@playwright/test";

const development = process.env.E2E_SERVER_MODE === "development";

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: "list",
  use: { baseURL: "http://127.0.0.1:3100", trace: "retain-on-failure" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    {
      name: "mobile",
      use: { ...devices["iPhone 13"], defaultBrowserType: "chromium" },
    },
  ],
  webServer: [
    {
      command: development
        ? "npm run dev -- --hostname 127.0.0.1 --port 3100"
        : "npm run start -- --hostname 127.0.0.1 --port 3100",
      url: "http://127.0.0.1:3100/login",
      reuseExistingServer: false,
      timeout: 120000,
      // The npm runner creates and removes an isolated PostgreSQL test database.
      env: {
        DATABASE_URL: process.env.DATABASE_URL!,
        BETTER_AUTH_SECRET: process.env.BETTER_AUTH_SECRET!,
        BETTER_AUTH_URL: "http://127.0.0.1:3100",
        NEXT_TELEMETRY_DISABLED: "1",
      },
    },
    {
      command:
        "node node_modules/next/dist/bin/next start --hostname 127.0.0.1 --port 3101",
      url: "http://127.0.0.1:3101/login",
      reuseExistingServer: false,
      env: {
        DATABASE_URL: "postgresql://test:test@127.0.0.1:1/unavailable",
        BETTER_AUTH_URL: "http://127.0.0.1:3101",
        BETTER_AUTH_SECRET: process.env.BETTER_AUTH_SECRET!,
        NEXT_TELEMETRY_DISABLED: "1",
      },
    },
  ],
});
