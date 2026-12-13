import { defineConfig, devices } from "@playwright/test";

const backendCommand =
  process.platform === "win32"
    ? "..\\backend\\.venv\\Scripts\\uvicorn.exe app.main:app --port 8000"
    : "../backend/.venv/bin/uvicorn app.main:app --port 8000";

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  reporter: [["list"]],
  use: {
    baseURL: process.env.E2E_BASE_URL || "http://localhost:3000",
    headless: true,
    viewport: { width: 1440, height: 900 },
    trace: process.env.CI ? "retain-on-failure" : "off",
  },
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        ...(process.env.CI ? {} : { channel: "chrome" }),
      },
    },
  ],
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : [
        {
          command: backendCommand,
          cwd: "../backend",
          url: "http://127.0.0.1:8000/api/v1/health",
          reuseExistingServer: !process.env.CI,
          timeout: 30000,
        },
        {
          command: "npm run dev -- -p 3000",
          url: "http://localhost:3000/api/v1/health",
          reuseExistingServer: !process.env.CI,
          timeout: 60000,
        },
      ],
});
