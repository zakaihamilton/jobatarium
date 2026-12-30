import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/visual",
  testMatch: "**/*.pw.ts",
  snapshotPathTemplate: "{testDir}/__screenshots__/{projectName}/{arg}{ext}",
  updateSnapshots: "none",
  workers: 1,
  use: { baseURL: "http://127.0.0.1:3310" },
  projects: [
    {
      name: "desktop-light",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1440, height: 900 },
        colorScheme: "light",
      },
    },
    {
      name: "mobile-dark",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 390, height: 844 },
        colorScheme: "dark",
      },
    },
  ],
  webServer: {
    command: "pnpm exec ui-preview serve",
    gracefulShutdown: { signal: "SIGTERM", timeout: 10000 },
    url: "http://127.0.0.1:3310/ui-preview",
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
