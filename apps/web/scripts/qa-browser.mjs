#!/usr/bin/env node
// The browser pass CLAUDE.md asks of a UI change, in one command, against the built site (`pnpm build:e2e` first): each
// route at 390×844 and 1440×900, light and dark, with axe (WCAG 2.2 A/AA), Archivo checked as loaded in
// document.fonts, its scripts run without an error, and a full-page screenshot of each. It serves dist/ itself on a free
// port, so a dev server or another checkout's preview on 4321 can never answer in place of this build.
// Exits 1 on an axe violation, a page without Archivo, an uncaught error, a console error QUIET doesn't name, an island
// on screen that doesn't hydrate, or a route that isn't in dist/; 2 when dist/ or Playwright's Chromium is missing.
// Screenshots and report.json go to --out (default apps/web/qa-output/, git-ignored).
// Usage: pnpm qa:browser [--routes /,/plan/] [--out docs/handoff/<package>] [--at 2026-11-19T17:57:00-08:00]
//                        [--sizes 390x844,1440x900] [--themes light,dark] [--no-js]
//                        [--dist dist-listed]  the build with Sacramento in the region switch (`pnpm build:listed`)
import { createReadStream, existsSync, mkdirSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, extname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import AxeBuilder from "@axe-core/playwright";
import { chromium } from "@playwright/test";

const ROUTES = ["/", "/plan/", "/timetable/", "/stations/", "/stations/?station=millbrae", "/stations/palo-alto/", "/ride/526/", "/alerts/", "/systems/bart/", "/map/", "/map/lines/", "/sac/", "/sac/stations/", "/sac/stations/?station=sacrt:16th-street-station", "/sac/stations/16th-street-station/", "/sac/stations/8th-k-station/"];
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22a", "wcag22aa"];
/** Where `pnpm build:e2e` looks for the live service (PUBLIC_LIVE_URL). Not a real host: answered here with 503. */
const LIVE = "http://live.test/";
/** Console errors that don't fail the run, each with why. Add one only for an error the page is right to cause. */
const QUIET = [
  // This pass has no live service, so the pages show the timetable. Chromium itself logs every request answered 503.
  (m) => m.location().url.startsWith(LIVE) && /^Failed to load resource: .* 503 /.test(m.text()),
];
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".webmanifest": "application/manifest+json", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".avif": "image/avif", ".ico": "image/x-icon", ".woff2": "font/woff2", ".woff": "font/woff", ".pbf": "application/x-protobuf", ".pmtiles": "application/octet-stream", ".txt": "text/plain", ".xml": "application/xml" };

const args = process.argv.slice(2);
const opt = (name) => { const i = args.indexOf(name); return i === -1 ? undefined : args[i + 1]; };
const list = (name, fallback) => (opt(name) ?? fallback).split(",").map((s) => s.trim()).filter(Boolean);
// pnpm runs this in apps/web; paths the caller gives are read from where they ran pnpm.
const callerDir = process.env.INIT_CWD ?? process.cwd();
const web = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const dist = resolve(web, opt("--dist") ?? "dist");
const out = resolve(callerDir, opt("--out") ?? join(web, "qa-output"));
const routes = list("--routes", ROUTES.join(","));
const sizes = list("--sizes", "390x844,1440x900").map((s) => { const [width, height] = s.split("x").map(Number); return { width, height }; });
const themes = list("--themes", "light,dark");
const at = opt("--at");
const noJs = args.includes("--no-js");

if (!existsSync(join(dist, "index.html"))) {
  console.error(`qa-browser: no build in ${dist}. Run \`pnpm build:e2e\` first.`);
  process.exit(2);
}

// dist/ as Pages serves it: /x/ is /x/index.html, ranges for the map's tiles, 404.html for anything else.
// The file a path names in dist/, or null: /x/ is x/index.html, and /x is x.html when there is no x (a page Astro
// builds as `404.html`). The server and the check that a route is in dist/ both ask this, so they can't disagree.
const inside = (file) => file === dist || file.startsWith(dist + sep);
function fileFor(path) {
  const file = resolve(dist, "." + path);
  if (!inside(file)) return null;
  if (existsSync(file)) return statSync(file).isDirectory() ? (existsSync(join(file, "index.html")) ? join(file, "index.html") : null) : file;
  return existsSync(file + ".html") ? file + ".html" : null;
}
const server = createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url, "http://qa").pathname);
  if (!inside(resolve(dist, "." + path))) return res.writeHead(403).end();
  let file = fileFor(path);
  const missing = !file;
  if (missing) file = join(dist, "404.html");
  if (!existsSync(file)) return res.writeHead(404).end();
  const size = statSync(file).size;
  const type = TYPES[extname(file)] ?? "application/octet-stream";
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? "");
  if (range && !missing) {
    const start = range[1] ? Number(range[1]) : size - Number(range[2]);
    const end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
    if (!(start >= 0 && start <= end)) return res.writeHead(416, { "content-range": `bytes */${size}` }).end();
    res.writeHead(206, { "content-type": type, "content-range": `bytes ${start}-${end}/${size}`, "content-length": end - start + 1, "accept-ranges": "bytes" });
    return createReadStream(file, { start, end }).pipe(res);
  }
  res.writeHead(missing ? 404 : 200, { "content-type": type, "content-length": size, "accept-ranges": "bytes" });
  createReadStream(file).pipe(res);
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const base = `http://127.0.0.1:${server.address().port}`;

let browser;
try {
  browser = await chromium.launch();
} catch (e) {
  console.error(`qa-browser: Playwright's Chromium won't start (${String(e.message).split("\n")[0]}).\nInstall the build the locked @playwright/test expects: pnpm --filter @caltrip/web exec playwright install chromium`);
  server.close();
  process.exit(2);
}

mkdirSync(out, { recursive: true });
const slug = (route) => route.replace(/^\/|\/$/g, "").replace(/[^a-z0-9]+/gi, "-") || "home";
const rows = [];

// Chromium's Page.captureScreenshot doesn't wait for a page to have something to copy. A page with no surface yet gets
// "Unable to capture screenshot" at once: the browser asks the compositor for a copy, the copy fails, is tried five more
// times in the same task, and is reported (content/browser/renderer_host/render_widget_host_impl.cc). Right after the
// scripted pass's four WebGL maps are torn down, a runner with two vCPUs can leave a new page without one for a second or
// more (#221: 14 of 60 looped runs on CI lost rows in the pass's first 0.6 to 1.5 s, 39 rows in all; squeezed onto one busy
// core a page waited up to 8 s). The scripted pass never asks that early (fonts, hydration, 400 ms and axe come first); the
// no-script pass asks as soon as `load` fires, and with script off there is nothing to wait on from the page
// (requestAnimationFrame never runs). A fixed delay doesn't do it: two seconds still lost 28 of 60 when squeezed. So ask
// again, for this error only, until the page has a surface. A page still without one after SHOT_PATIENCE_MS is a real
// failure. How long a page made it wait is in the report and the summary, so a runner that gets slower shows.
const SHOT_PATIENCE_MS = 20_000;
const HYDRATE_MS = 10_000;
const pause = (ms) => new Promise((done) => setTimeout(done, ms));
async function capture(page, path) {
  const began = Date.now();
  for (let attempts = 1; ; attempts++) {
    try {
      await page.screenshot({ path, fullPage: true });
      return { attempts, waitedMs: Date.now() - began };
    } catch (e) {
      const waitedMs = Date.now() - began;
      if (!/Unable to capture screenshot/.test(String(e.message)) || waitedMs > SHOT_PATIENCE_MS) {
        e.message = `${String(e.message ?? e).split("\n")[0]} (${attempts} attempt${attempts === 1 ? "" : "s"} over ${waitedMs} ms)`;
        throw e;
      }
      await pause(Math.min(50 * 2 ** (attempts - 1), 1000));
    }
  }
}

async function pass({ width, height }, theme, js) {
  const context = await browser.newContext({ viewport: { width, height }, colorScheme: theme, reducedMotion: "reduce", javaScriptEnabled: js });
  if (at && js) await context.clock.setFixedTime(new Date(at));
  // A build with PMTILES_URL (a devbox's apps/web/.env sets it) reads the production tiles on R2, whose CORS allows
  // localhost:4321 and the Pages origins but not this server's port. Fetch them here and hand them to the page.
  await context.route((url) => url.pathname.endsWith(".pmtiles") && url.origin !== base, async (route) => {
    const response = await route.fetch().catch(() => null);
    if (!response) return route.abort();
    await route.fulfill({ response, headers: { ...response.headers(), "access-control-allow-origin": "*" } });
  });
  await context.route(`${LIVE}**`, (route) => route.fulfill({ status: 503, headers: { "access-control-allow-origin": "*" }, body: "qa-browser: no live service" }));
  for (const route of routes) {
    const row = { route, width, theme, js, axe: [], archivo: null, scriptErrors: [], unhydrated: [], error: null, shot: null };
    rows.push(row);
    if (!fileFor(route.split("?")[0])) { row.error = "not in dist/"; continue; }
    const page = await context.newPage();
    page.on("console", (m) => { if (m.type() === "error" && !QUIET.some((ok) => ok(m))) row.scriptErrors.push(`console: ${m.text()}${m.location().url ? ` (${m.location().url})` : ""}`); });
    page.on("pageerror", (e) => row.scriptErrors.push(`uncaught: ${e.message ?? e}`));
    try {
      await page.goto(base + route, { waitUntil: "load", timeout: 45_000 });
      if (js) {
        await page.evaluate(() => document.fonts.ready);
        // Islands hydrate on view: wait for the ones on screen, not the ones further down. An astro-island is
        // `display: contents` and has no box of its own (its rectangle is all zeros, which once made this wait pass
        // at once for every island), so its children say where it is. One that draws nothing isn't waited for, nor
        // is a client:media island at a width its query doesn't match: it never hydrates there.
        const waiting = () => [...document.querySelectorAll("astro-island[ssr]")].filter((el) => {
          if (el.getAttribute("client") === "media") {
            let query = "";
            try { query = JSON.parse(el.getAttribute("opts") ?? "{}").value ?? ""; } catch { /* no query to read */ }
            if (query && !matchMedia(query).matches) return false;
          }
          return ![...el.children].every((child) => {
            const r = child.getBoundingClientRect();
            return (r.width === 0 && r.height === 0) || r.bottom < 0 || r.top > innerHeight;
          });
        }).map((el) => /([^/]+?)(\.[^/]*)?$/.exec(el.getAttribute("component-url") ?? "")?.[1] ?? "island");
        const began = Date.now();
        while ((row.unhydrated = await page.evaluate(waiting)).length && Date.now() - began < HYDRATE_MS) await pause(50);
        await page.waitForTimeout(400);
        // check() is true when no face of a family exists at all, so look for a loaded "Archivo" face itself.
        row.archivo = await page.evaluate(() => [...document.fonts].some((f) => f.family.replace(/["']/g, "") === "Archivo" && f.status === "loaded"));
        const result = await new AxeBuilder({ page }).withTags(TAGS).analyze();
        row.axe = result.violations.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.length, target: v.nodes[0]?.target?.join(" ") }));
      }
      row.shot = join(out, `${slug(route)}-${width}-${theme}${js ? "" : "-nojs"}.png`);
      const taken = await capture(page, row.shot);
      if (taken.attempts > 1) Object.assign(row, { shotAttempts: taken.attempts, shotWaitedMs: taken.waitedMs });
    } catch (e) {
      row.error = String(e.message ?? e).split("\n")[0];
    }
    await page.close();
  }
  await context.close();
}

const started = Date.now();
await Promise.all(sizes.flatMap((size) => themes.map((theme) => pass(size, theme, true))));
if (noJs) await Promise.all(sizes.flatMap((size) => themes.map((theme) => pass(size, theme, false))));
await browser.close();
server.close();

const order = (r) => [!r.js, routes.indexOf(r.route), r.width, themes.indexOf(r.theme)];
rows.sort((a, b) => { const x = order(a), y = order(b); return x.reduce((d, v, i) => d || (v > y[i]) - (v < y[i]), 0); });
const problems = (r) => [
  ...r.axe.map((v) => `${v.id}×${v.nodes}`),
  ...(r.js && !r.error && !r.archivo ? ["ARCHIVO NOT LOADED"] : []),
  ...(r.unhydrated.length ? [`NOT HYDRATED after ${HYDRATE_MS / 1000} s: ${r.unhydrated.join(", ")}`] : []),
  ...(r.scriptErrors.length ? [`${r.scriptErrors.length} SCRIPT ERROR(S)`] : []),
];
const failed = rows.filter((r) => r.error || problems(r).length);
for (const r of rows) {
  const found = problems(r).join(", ");
  const verdict = r.error ? `ERROR ${r.error}${found ? `, ${found}` : ""}` : found || (r.js ? "clean" : "no script: screenshot only");
  console.log(`${r.route.padEnd(24)} ${String(r.width).padStart(4)} ${r.theme.padEnd(5)} ${verdict}${r.shotWaitedMs ? ` · screenshot waited ${r.shotWaitedMs} ms` : ""}`);
}
const waited = rows.filter((r) => r.shotWaitedMs);
if (waited.length) console.log(`\n${waited.length} screenshot(s) waited for their page to have a surface to copy (Chromium says "Unable to capture screenshot" until it does), the longest ${Math.max(...waited.map((r) => r.shotWaitedMs))} ms.`);
writeFileSync(join(out, "report.json"), JSON.stringify({ base: "dist/", at: at ?? null, tags: TAGS, rows }, null, 2));
const errors = [...new Set(rows.flatMap((r) => r.scriptErrors.map((e) => e.replaceAll(base, "").replace(/\?astro-retry=\d+/g, ""))))];
if (errors.length) console.log(`\nScript errors (${errors.length} distinct):\n${errors.slice(0, 10).map((e) => `  ${e.slice(0, 300)}`).join("\n")}`);
console.log(`\n${rows.length} runs in ${Math.round((Date.now() - started) / 1000)} s: ${failed.length ? `${failed.length} failed` : "all clean"}. Screenshots and report.json in ${out}`);
process.exit(failed.length ? 1 : 0);
