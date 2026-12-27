// Browser tests against the built site: `pnpm build:e2e` first, then `pnpm e2e` (all of them) or `pnpm e2e:core` (the
// @core set `pnpm verify` runs). They need a Chromium (`pnpm --filter @caltrip/web exec playwright install chromium`).
// For axe, Archivo and screenshots across the routes, `pnpm qa:browser` (scripts/qa-browser.mjs) serves dist/ itself.
import { availableParallelism } from "node:os";
import { defineConfig } from "@playwright/test";

const CI = Boolean(process.env.CI);

export default defineConfig({
  testDir: "e2e",
  timeout: 60_000,
  expect: { timeout: 10_000 }, // 5 s, the default, is too short for a lazy chunk on a machine shared with other runs
  forbidOnly: CI,
  // Tests in one file run side by side too: each has its own context, and what a file keeps in module scope
  // (alerts-honesty's server, from beforeAll) is per worker. Each page draws WebGL in software, so half the cores.
  fullyParallel: true,
  workers: CI ? 2 : Math.min(4, Math.max(1, Math.floor(availableParallelism() / 2))),
  // CI keeps an HTML report (uploaded when a test fails) next to the usual list.
  reporter: CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: { baseURL: process.env.E2E_BASE_URL ?? `http://localhost:${process.env.E2E_PORT}`, reducedMotion: "reduce", trace: CI ? "retain-on-failure" : "off" },
  webServer: {
    // The preview takes a free port (or E2E_PORT, or the next free one after it) and prints it; Playwright reads it
    // from that line into E2E_PORT before the workers load this file. So the tests only ever reach the server this
    // run started, never `pnpm dev` or another checkout's build.
    // `--ignore-lock`: a one-off foreground server that Playwright stops. Without it Astro backgrounds the preview
    // when it detects a coding agent (and the test run leaves it running), or skips it when a preview is already up.
    command: `pnpm exec astro preview --host --port ${process.env.E2E_PORT ?? 0} --ignore-lock`,
    wait: { stdout: /Local.*?http:\/\/localhost:(?<e2e_port>\d+)/ },
    env: { FORCE_COLOR: "0" }, // no escape codes inside the address
    timeout: 60_000,
  },
  projects: [{ name: "chromium", use: { browserName: "chromium" } }],
});
