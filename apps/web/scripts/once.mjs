#!/usr/bin/env node
// One fact once (WP14, #108; docs/screens.md › One fact once): scans a built dist/ and fails when
//   - on Now, Plan, a station page or a Ride page, a time is printed more than twice in <main> outside <noscript>;
//   - the heritage sentence appears on any page but /;
//   - "not affiliated" appears other than once on a page (the footer's line, or on the map the sheet's);
//   - any page or script says a block has no data ("arrives with live data", "Not in the published schedule"),
//     where the block could simply be absent;
//   - a stylesheet, or a <style> block inlined into a page, hides the site header or footer (a stylesheet would hide
//     them on every page that loads it).
// It reads the HTML the build wrote, so it sees what a reader gets before hydration (and, with PUBLIC_SCENARIO=1, the
// scenario's moment). What islands render after hydration (the Now hero, the boards, Plan's options) it can't see;
// the banned phrases are also searched for in the scripts, which is where that text would come from.
// Usage: node scripts/once.mjs [dist]
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";

const dist = process.argv[2] ?? "dist";
if (!existsSync(dist)) {
  console.log(`once: no ${dist}/ to check (run the build first); skipped.`);
  process.exit(0);
}
const files = [];
(function walk(dir) {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.(html|js|mjs|css)$/.test(f)) files.push(p);
  }
})(dist);
const route = (f) => "/" + relative(dist, f).split(sep).join("/").replace(/index\.html$/, "");
const html = files.filter((f) => f.endsWith(".html"));
const problems = [];

/** The text of some HTML: no scripts, templates or styles; inline tags joined (a time's digits are separate spans). */
const textOf = (h) => h
  .replace(/<(script|template|style)\b[\s\S]*?<\/\1>/g, " ")
  .replace(/<\/?(span|strong|b|em|i|wbr|abbr|time|small)\b[^>]*>/g, "")
  .replace(/<[^>]+>/g, " ")
  .replace(/&nbsp;|&#160;/g, " ")
  .replace(/&amp;/g, "&").replace(/&#39;|&#x27;|&rsquo;/g, "'");
const bodyOf = (h) => h.slice(h.indexOf("<body"), h.lastIndexOf("</body>"));
const mainOf = (h) => { const a = h.indexOf("<main"), b = h.lastIndexOf("</main>"); return a < 0 || b < 0 ? "" : h.slice(a, b); };
// 12-hour clock times as the app prints them ("6:20", "12:05"), wherever they sit in the text.
const TIME = /(?:1[0-2]|[1-9]):[0-5]\d/g;

// The scenario's build renders the islands' moment into the HTML, Plan's open rows included, whose stop lists print
// other trains' times; the count can't tell those apart from a repeat, so it runs on the default build only.
const scenario = html.some((f) => readFileSync(f, "utf8").includes('name="caltrip-scenario"'));
const timed = (r) => !scenario && (r === "/" || r === "/plan/" || /^\/stations\/[^/]+\/$/.test(r) || /^\/ride\/[^/]+\/$/.test(r));
const BANNED = [/arrives with live data/i, /Not in the published schedule/i];
const HERITAGE = /oldest continually operating rail system/i;
let checked = 0;

for (const f of html) {
  const r = route(f), h = readFileSync(f, "utf8");
  const body = textOf(bodyOf(h));
  if (HERITAGE.test(body) && r !== "/") problems.push(`${r}: the heritage sentence (Now's footer only)`);
  if (r === "/" && !HERITAGE.test(body)) problems.push(`/: the heritage sentence is missing from Now's footer`);
  const affiliated = body.match(/not affiliated/gi)?.length ?? 0;
  if (affiliated !== 1) problems.push(`${r}: "not affiliated" ${affiliated} times (once per page)`);
  for (const b of BANNED) if (b.test(body)) problems.push(`${r}: says "${body.match(b)[0]}"; leave the block out instead`);
  if (!timed(r)) continue;
  checked++;
  const counts = new Map();
  for (const t of textOf(mainOf(h).replace(/<noscript>[\s\S]*?<\/noscript>/g, " ")).match(TIME) ?? []) counts.set(t, (counts.get(t) ?? 0) + 1);
  for (const [t, n] of counts) if (n > 2) problems.push(`${r}: ${t} printed ${n} times in <main> (at most twice)`);
}
for (const f of files.filter((x) => /\.(js|mjs)$/.test(x))) {
  const s = readFileSync(f, "utf8");
  for (const b of BANNED) if (b.test(s)) problems.push(`${relative(dist, f)}: a script says "${s.match(b)[0]}"`);
}
// Astro inlines small stylesheets into the page (`build.inlineStylesheets: "auto"`), so a rule can be in a <style> tag
// as well as in dist/**/*.css (#163). Print may hide them.
const hidesChrome = (css) => /\.site-(header|footer)[^{]*\{[^}]*display:\s*none/.test(css.replace(/@media print\{[^@]*\}\}/g, ""));
for (const f of files.filter((x) => x.endsWith(".css"))) {
  if (hidesChrome(readFileSync(f, "utf8"))) problems.push(`${relative(dist, f)}: hides the site header or footer`);
}
for (const f of html) {
  const inline = [...readFileSync(f, "utf8").matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join("\n");
  if (hidesChrome(inline)) problems.push(`${relative(dist, f)}: an inline <style> hides the site header or footer`);
}

if (problems.length) {
  console.error(`once: ${problems.length} problem(s):\n  ${problems.slice(0, 40).join("\n  ")}${problems.length > 40 ? `\n  … and ${problems.length - 40} more` : ""}`);
  process.exit(1);
}
console.log(`once: ${html.length} pages${scenario ? " (the scenario's build: times not counted)" : `, ${checked} with times checked`}; each fact once.`);
