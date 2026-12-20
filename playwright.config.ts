import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "e2e",
  workers: 1,
  timeout: 60000,
  expect: { timeout: 12000 },
  use: {
    baseURL: "http://127.0.0.1:3000",
    channel: process.env.CI ? undefined : "chrome",
    screenshot: "only-on-failure",
  },
  webServer: [
    {
      command: "pnpm --filter @medicompare/api start",
      url: "http://127.0.0.1:4000/v1/health",
    },
    {
      command: "pnpm --filter @medicompare/marketplace-web start",
      url: "http://127.0.0.1:3000",
    },
    {
      command: "pnpm --filter @medicompare/erp-web start",
      url: "http://127.0.0.1:3001",
    },
  ].map((server) => ({
    ...server,
    reuseExistingServer: !process.env.CI,
    timeout: 90000,
  })),
});
