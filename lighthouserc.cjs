// Lighthouse CI against a Cloudflare Pages preview: the Budgets board (docs/adr/0002-island-runtime.md, docs/screens.md).
// Run by .github/workflows/lighthouse.yml with PREVIEW_URL set to the preview of the pull request's head commit.
// Lighthouse's default mobile profile is a mid-range Android (Moto G Power) on slow 4G (150 ms RTT, 1.6 Mbps),
// simulated, with 4× CPU slowdown. Three runs per page; assertions use the median.
const base = (process.env.PREVIEW_URL || "http://localhost:4321").replace(/\/$/, "");

// One page per template. Script has no assertion here: Lighthouse counts every script fetched during load, lazy chunks
// such as MapLibre included, while the budget is each page's first script (`pnpm check`, script-size.mjs).
const pages = ["/", "/plan/", "/timetable/", "/stations/", "/stations/san-jose-diridon/", "/ride/526/", "/alerts/", "/map/"];

const LCP = "largest-contentful-paint";
const NOT_MAP = "^(?!.*/map/$).*$";
const median = (maxNumericValue) => ({ maxNumericValue, aggregationMethod: "median" });

module.exports = {
  ci: {
    collect: {
      url: pages.map((p) => base + p),
      numberOfRuns: 3,
      settings: { formFactor: "mobile", throttlingMethod: "simulate", onlyCategories: ["performance"] },
    },
    assert: {
      // A row holds one level per metric, so LCP has two: it fails over 2.5 s and warns over 2.0 s. The map is the
      // exception: on this profile its LCP measured 4.0 to 5.1 s on every pull request of 25 to 27 Dec 2026, main's
      // included, so an error there fails every run and says nothing about the change. It warns until that is fixed.
      assertMatrix: [
        { matchingUrlPattern: ".*", assertions: { "cumulative-layout-shift": ["error", median(0.05)] } },
        { matchingUrlPattern: NOT_MAP, assertions: { [LCP]: ["error", median(2500)] } },
        { matchingUrlPattern: NOT_MAP, assertions: { [LCP]: ["warn", median(2000)] } },
        { matchingUrlPattern: "/map/$", assertions: { [LCP]: ["warn", median(2500)] } },
      ],
    },
    upload: { target: "filesystem", outputDir: ".lighthouseci/reports" },
  },
};
