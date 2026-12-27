import { defineConfig, devices } from "@playwright/test";

const port = 4174;
export default defineConfig({
  testDir: "tests",
  fullyParallel: true,
  reporter: [["list"]],
  use: { baseURL: `http://localhost:${port}`, trace: "retain-on-failure" },
  webServer: { command: `node scripts/serve.mjs ${port}`, url: `http://localhost:${port}/demo/test.html`, reuseExistingServer: true },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});
