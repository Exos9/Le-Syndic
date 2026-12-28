import { defineConfig } from "@playwright/test";

const url = "http://localhost:3100";

export default defineConfig({
  testDir: "tests/e2e",
  timeout: 60_000,
  workers: 2,
  use: {
    baseURL: url,
    // Set this to use a Chromium that Playwright did not install itself.
    launchOptions: { executablePath: process.env.CHROMIUM_PATH },
    viewport: { width: 360, height: 740 }, locale: "en-GB", timezoneId: "Europe/Paris",
  },
  // Run `pnpm build` first. This starts the built app, the worker, a new
  // database and a stand-in for Authentik.
  webServer: {
    command: "node_modules/.bin/tsx tests/support/stack.ts",
    url: `${url}/api/health`,
    timeout: 60_000,
    gracefulShutdown: { signal: "SIGTERM", timeout: 10_000 },
  },
});
