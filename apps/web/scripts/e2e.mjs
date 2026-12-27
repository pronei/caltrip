#!/usr/bin/env node
// `playwright test` with pnpm's `--` taken out: pnpm passes it on, and Playwright ignores every argument after it, so
// `pnpm e2e -- map-free` would run the whole suite.
process.argv = [...process.argv.slice(0, 2), "test", ...process.argv.slice(2).filter((a) => a !== "--")];
await import("@playwright/test/cli");
