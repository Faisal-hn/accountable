import { defineConfig } from "@playwright/test";
import { E2E_DB_PATH } from "./e2e/dbPath";

const apiPort = 8010;
const webPort = 5174;
const dbPath = E2E_DB_PATH;

export default defineConfig({
  testDir: "e2e",
  fullyParallel: false,
  workers: 1,
  reporter: "list",
  use: {
    baseURL: `http://127.0.0.1:${webPort}`,
    channel: "chrome",
    timezoneId: "UTC",
    trace: "on-first-retry",
  },
  webServer: [
    {
      command: `uv run uvicorn backend.main:app --host 127.0.0.1 --port ${apiPort}`,
      url: `http://127.0.0.1:${apiPort}/api/health`,
      reuseExistingServer: !process.env.CI,
      env: {
        ...process.env,
        ACCOUNTABLE_DB: dbPath,
        ACCOUNTABLE_TODAY: "2026-06-15",
      },
    },
    {
      command: `npm run dev -w frontend -- --host 127.0.0.1 --port ${webPort}`,
      url: `http://127.0.0.1:${webPort}`,
      reuseExistingServer: !process.env.CI,
      env: {
        ...process.env,
        VITE_PORT: String(webPort),
        VITE_API_ORIGIN: `http://127.0.0.1:${apiPort}`,
      },
    },
  ],
});
