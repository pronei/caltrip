// Browser tests against the built site (`pnpm build` first): `pnpm --filter @caltrip/web e2e`. They need a Chromium
// (`pnpm --filter @caltrip/web exec playwright install chromium`), so they aren't part of `pnpm check`; CI runs them in
// the `e2e` job of `.github/workflows/ci.yml`. `E2E_PORT` serves the preview on another port when 4321 is taken.
// For axe, Archivo and screenshots across the routes, `pnpm qa:browser` (scripts/qa-browser.mjs) serves dist/ itself.
import { defineConfig } from "@playwright/test";

const port = Number(process.env.E2E_PORT ?? 4321);
const CI = Boolean(process.env.CI);

export default defineConfig({
  testDir: "e2e",
  timeout: 60_000,
  forbidOnly: CI,
  // CI keeps an HTML report (uploaded when a test fails) next to the usual list.
  reporter: CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: { baseURL: process.env.E2E_BASE_URL ?? `http://localhost:${port}`, reducedMotion: "reduce", trace: CI ? "retain-on-failure" : "off" },
  webServer: {
    // `--ignore-lock`: a one-off foreground server that Playwright stops. Without it Astro backgrounds the preview
    // when it detects a coding agent (and the test run leaves it running), or skips it when a preview is already up.
    command: `pnpm exec astro preview --host --port ${port} --ignore-lock`,
    url: `http://localhost:${port}/map/`,
    // Never reuse a server already on the port: it may be `pnpm dev` or another checkout's build, and the tests would
    // pass or fail against the wrong site. A taken port fails the run instead; set E2E_PORT.
    reuseExistingServer: false,
    timeout: 60_000,
  },
  projects: [{ name: "chromium", use: { browserName: "chromium" } }],
});
