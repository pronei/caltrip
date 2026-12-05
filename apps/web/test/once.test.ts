// One fact once (WP14, #108): `once.mjs` passes a site that says each thing once and fails each kind of repeat.
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const script = join(__dirname, "../scripts/once.mjs");
const HERITAGE = "Caltrain describes its line as the oldest continually operating rail system west of the Mississippi.";
const FOOT = "<footer><p>Caltrip is an unofficial prototype, not affiliated with Caltrain.</p></footer>";
// A time as TimeDisplay prints it: each figure its own span.
const time = (t: string) => `<span>${[...t].map((c) => `<span>${c}</span>`).join("")}</span><span>PM</span>`;

function site(pages: Record<string, string>, extra: Record<string, string> = {}): string {
  const dist = mkdtempSync(join(tmpdir(), "once-"));
  for (const [route, body] of Object.entries(pages)) {
    mkdirSync(join(dist, route), { recursive: true });
    writeFileSync(join(dist, route, "index.html"), `<html><head><meta property="og:image:alt" content="Unofficial, not affiliated with Caltrain."></head><body>${body}</body></html>`);
  }
  for (const [path, text] of Object.entries(extra)) {
    mkdirSync(join(dist, path, ".."), { recursive: true });
    writeFileSync(join(dist, path), text);
  }
  return dist;
}
const run = (dist: string) => { const r = spawnSync(process.execPath, [script, dist], { encoding: "utf8" }); return { code: r.status, out: r.stdout + r.stderr }; };
const good = {
  "": `<main><p>Next ${time("6:20")}</p><ul><li>${time("6:20")}</li><li>${time("6:25")}</li></ul><noscript>${time("6:20")} ${time("6:20")}</noscript></main><footer>${HERITAGE}<p>not affiliated with Caltrain</p></footer>`,
  "plan": `<main>${time("12:30")}${time("1:00")}</main>${FOOT}`,
};

describe("once.mjs", () => {
  it("passes when each fact appears once (a time at most twice, <noscript> aside)", () => {
    expect(run(site(good))).toMatchObject({ code: 0 });
  });
  it("fails a time printed three times in <main>", () => {
    const r = run(site({ ...good, "stations/palo-alto": `<main>${time("6:20")}<p>${time("6:20")}</p><p>${time("6:20")}</p></main>${FOOT}` }));
    expect(r.code).toBe(1);
    expect(r.out).toContain("/stations/palo-alto/: 6:20 printed 3 times");
  });
  it("fails the heritage sentence off Now, and the disclaimer twice", () => {
    const r = run(site({ ...good, plan: `<main></main><footer>${HERITAGE}</footer>${FOOT}${FOOT}` }));
    expect(r.out).toContain("/plan/: the heritage sentence");
    expect(r.out).toContain(`/plan/: "not affiliated" 2 times`);
  });
  it("fails a block that says there is no data, in a page or a script", () => {
    const r = run(site({ ...good, plan: `<main><p>Status arrives with live data</p></main>${FOOT}` }, { "_astro/a.js": `x="Not in the published schedule"` }));
    expect(r.out).toContain(`/plan/: says "arrives with live data"`);
    expect(r.out).toContain(`a script says "Not in the published schedule"`);
  });
  it("fails a stylesheet that hides the site header", () => {
    const r = run(site(good, { "_astro/m.css": "._x_1{color:red}.site-header,.site-footer{display:none}" }));
    expect(r.out).toContain("hides the site header or footer");
  });
  it("fails a <style> inlined into a page that hides the site header or footer (#163)", () => {
    const head = (css: string) => `<style>${css}</style>`;
    for (const css of [".site-header{display:none}", "@media (min-width:60em){.site-footer { display: none }}", ".x{color:red}.site-header[data-a]{padding:0;display:none}"]) {
      const dist = site(good);
      writeFileSync(join(dist, "plan", "index.html"), readFileSync(join(dist, "plan", "index.html"), "utf8").replace("</head>", `${head(css)}</head>`));
      const r = run(dist);
      expect(r.code, css).toBe(1);
      expect(r.out).toContain("plan/index.html: an inline <style> hides the site header or footer");
    }
  });
  it("passes inline styles that only restyle the header, or hide it in print", () => {
    const dist = site(good);
    writeFileSync(join(dist, "plan", "index.html"), readFileSync(join(dist, "plan", "index.html"), "utf8").replace("</head>", "<style>.site-header{position:sticky}@media print{.site-header,.site-footer{display:none}}</style></head>"));
    expect(run(dist)).toMatchObject({ code: 0 });
  });
});
