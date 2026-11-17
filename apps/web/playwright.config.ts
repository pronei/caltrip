// Browser tests against the built site (`pnpm build` first): `pnpm --filter @caltrip/web e2e`. They need a Chromium
// (`pnpm --filter @caltrip/web exec playwright install chromium`), so they aren't part of `pnpm check`.
import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "e2e",
  timeout: 60_000,
  use: { baseURL: process.env.E2E_BASE_URL ?? "http://localhost:4321", reducedMotion: "reduce" },
  webServer: { command: "pnpm preview", url: "http://localhost:4321/map/", reuseExistingServer: true, timeout: 60_000 },
  projects: [{ name: "chromium", use: { browserName: "chromium" } }],
});
