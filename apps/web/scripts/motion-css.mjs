#!/usr/bin/env node
// The kit's motion stylesheet must reach the built app (WP7): a bare CSS import in the kit's index.ts is tree-shaken away
// in the app's bundle, which once left every CSS-driven animation dead. Fails unless
//   (a) some dist/_astro/*.css file holds every ct-* keyframe, and
//   (b) every page that uses a motion class or loads an island links a stylesheet that holds @keyframes ct-arrive, and
//   (c) at least one such page was checked, and
//   (d) no station page links a stylesheet the home page does not: its own CSS must stay inlined (under Astro's 4 KB limit),
//       or taps into it lose the page transition when the service worker serves the page.
//   A missing dist/ skips (exit 0), as honest.mjs does.
// Usage: node scripts/motion-css.mjs [dist]
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

const dist = process.argv.slice(2).find((a) => !a.startsWith("--")) ?? "dist";
if (!existsSync(dist)) {
  console.log(`motion-css: no ${dist}/ to check (run the build first); skipped.`);
  process.exit(0);
}
const walk = (dir, out = []) => {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
};
const files = walk(dist);
const keyframes = ["ct-arrive", "ct-arrive-solid", "ct-depart", "ct-fade", "ct-draw", "ct-signal", "ct-signal-run", "ct-swing", "ct-shimmer"];
const has = (text, name) => new RegExp(`@keyframes\\s+${name}\\s*\\{`).test(text);

const sheets = new Map(files.filter((f) => /[\\/]_astro[\\/].*\.css$/.test(f)).map((f) => [resolve(f), readFileSync(f, "utf8")]));
const problems = [];
const complete = [...sheets].filter(([, t]) => keyframes.every((k) => has(t, k)));
if (!complete.length) {
  const missing = keyframes.filter((k) => ![...sheets.values()].some((t) => has(t, k)));
  problems.push(`no stylesheet in ${dist}/_astro/ holds every motion keyframe (never found: ${missing.join(", ") || "all together in one file"})`);
}

const usesMotion = /class="[^"]*\bct-(arrive|depart|fade|draw|signal|swing|shimmer|stagger)\b/;
const pages = files.filter((f) => f.endsWith(".html"));
let checked = 0;
for (const page of pages) {
  const text = readFileSync(page, "utf8");
  if (!usesMotion.test(text) && !text.includes("<astro-island")) continue;
  checked++;
  const links = [...text.matchAll(/<link\b[^>]*>/g)].map((m) => m[0]).filter((t) => /rel=["']?stylesheet/.test(t));
  const hrefs = links.map((t) => /href=["']?([^"'\s>]+)/.exec(t)?.[1]).filter(Boolean);
  const loaded = hrefs.some((h) => {
    const file = h.startsWith("/") ? join(dist, h) : resolve(dirname(page), h);
    const css = sheets.get(resolve(file));
    return css !== undefined && has(css, "ct-arrive");
  });
  // Inline <style> blocks count too (Astro may inline small sheets).
  const inline = [...text.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/g)].some((m) => has(m[1], "ct-arrive"));
  if (!loaded && !inline) problems.push(`${page}: uses motion or an island but links no stylesheet with @keyframes ct-arrive`);
}

// (d) Station pages: every linked stylesheet is one the home page links too.
const sheetHrefs = (text) => [...text.matchAll(/<link\b[^>]*>/g)].map((m) => m[0]).filter((t) => /rel=["']?stylesheet/.test(t)).map((t) => /href=["']?([^"'\s>]+)/.exec(t)?.[1]).filter(Boolean);
const home = join(dist, "index.html");
const stationPages = pages.filter((f) => /[\\/]stations[\\/][^\\/]+[\\/]index\.html$/.test(f));
if (existsSync(home) && stationPages.length) {
  const shared = new Set(sheetHrefs(readFileSync(home, "utf8")));
  for (const page of stationPages) {
    const own = sheetHrefs(readFileSync(page, "utf8")).filter((h) => !shared.has(h));
    if (own.length) {
      problems.push(`${page}: links ${own.join(", ")}, which the home page does not; the station page's CSS has outgrown Astro's 4 KB inline limit and its page transition will be skipped`);
      break;
    }
  }
} else problems.push(`no home page or no station pages in ${dist}/, so the station stylesheet check looked at nothing`);

// A check that looked at nothing proves nothing: an empty or wrong dist must not pass.
if (!checked) problems.push(`no page in ${dist}/ uses motion or loads an island, so nothing was checked`);
if (problems.length) {
  console.error(`motion-css: FAILED\n  ${problems.join("\n  ")}`);
  process.exit(1);
}
console.log(`motion-css: ok (${complete.length} stylesheet(s) with all ${keyframes.length} keyframes; ${checked} page(s) load one).`);
