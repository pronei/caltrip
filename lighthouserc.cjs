// Lighthouse CI against a Cloudflare Pages preview: the Budgets board (docs/adr/0002-island-runtime.md, docs/screens.md).
// Run by .github/workflows/lighthouse.yml with PREVIEW_URL set to the preview of the pull request's head commit.
// Lighthouse's default mobile profile is a mid-range Android (Moto G Power) on slow 4G (150 ms RTT, 1.6 Mbps),
// simulated, with 4× CPU slowdown. Three runs per page; assertions use the median.
const base = (process.env.PREVIEW_URL || "http://localhost:4321").replace(/\/$/, "");

// One page per template. The map's first script is held to the budget by `pnpm check` (script-size.mjs): Lighthouse
// counts every script fetched during load, and the map loads MapLibre lazily during load on purpose.
const pages = ["/", "/plan/", "/timetable/", "/stations/", "/stations/san-jose-diridon/", "/ride/526/", "/alerts/", "/map/"];

const timing = {
  "largest-contentful-paint": ["error", { maxNumericValue: 2000, aggregationMethod: "median" }],
  "cumulative-layout-shift": ["error", { maxNumericValue: 0.05, aggregationMethod: "median" }],
};

module.exports = {
  ci: {
    collect: {
      url: pages.map((p) => base + p),
      numberOfRuns: 3,
      settings: { formFactor: "mobile", throttlingMethod: "simulate", onlyCategories: ["performance"] },
    },
    assert: {
      assertMatrix: [
        {
          matchingUrlPattern: "^(?!.*/map/).*$",
          // 70 KB of script on the wire. Pages serves brotli, so this is looser than the gzip budget `pnpm check` holds.
          assertions: { ...timing, "resource-summary:script:size": ["error", { maxNumericValue: 70 * 1024, aggregationMethod: "median" }] },
        },
        { matchingUrlPattern: ".*/map/.*", assertions: timing },
      ],
    },
    upload: { target: "filesystem", outputDir: ".lighthouseci/reports" },
  },
};
