#!/usr/bin/env node
// Script per page in a built `dist/`: inline scripts plus every module an island or <script src> loads
// before any lazy import(), gzip and brotli. "framework" is what the island renderer pulls in (Preact, its hooks,
// compat and the JSX runtime: one `preact` chunk, see astro.config.mjs); "app" is the rest.
// With --check, exits 1 if a page's gzip total is over its limit below (the budget, ADR 0002) or its first script holds
// something that must load later, 2 if dist has no pages. The build that counts has PUBLIC_LIVE_URL (`pnpm build:e2e`,
// as the deploy's does): it adds the live client and the header's alerts count.
// Usage: node scripts/script-size.mjs [dist] [--json] [--check]
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { brotliCompressSync, gzipSync, constants } from "node:zlib";

/** The limit for each page, in KB gzip: the first row whose pattern matches its route. A region's map is under its id: /sac/map/. */
const LIMITS = [
  { pages: "map pages", route: /^(\/[a-z]+)?\/map\//, kb: 90 },
  { pages: "every other page", route: /^/, kb: 45 },
];
/** What no page's first script may hold, by text only it has (test/script-size.test.ts checks each still has it). */
const LATER = [
  { what: "MapLibre", text: /maplibregl-canvas-container/, instead: "load it with import()" },
  { what: "the schedule JSON", text: /shapeId\\?"?:\s*\\?["'`]p_\d/, instead: "read it in frontmatter and give the island props" },
];

const args = process.argv.slice(2);
const check = args.includes("--check");
const unknown = args.find((a) => a.startsWith("--") && !["--json", "--check"].includes(a));
if (unknown) {
  console.error(`script-size: unknown option ${unknown}`);
  process.exit(2);
}
const dist = args.find((a) => !a.startsWith("--")) ?? "dist";
const json = args.includes("--json");
const gz = (b) => gzipSync(b, { level: 9 }).length;
const br = (b) => brotliCompressSync(b, { params: { [constants.BROTLI_PARAM_QUALITY]: 11 } }).length;

const pages = [];
(function walk(dir) {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) walk(p);
    else if (f.endsWith(".html")) pages.push(p);
  }
})(dist);

const cache = new Map();
function file(url) {
  if (!cache.has(url)) {
    const buf = readFileSync(join(dist, url));
    const text = buf.toString();
    // Static imports only: `import"./x.js"`, `import{a}from"./x.js"`, `export{a}from"./x.js"`. import() is lazy.
    const deps = [...text.matchAll(/(?:import|export)\s*(?:[\w*{}\s,$]+from\s*)?["'](\.\/[^"']+\.js)["']/g)].map((m) => new URL(m[1], `http://x${url}`).pathname);
    cache.set(url, { text, deps, gzip: gz(buf), brotli: br(buf) });
  }
  return cache.get(url);
}
function closure(entries) {
  const seen = new Set(), stack = [...entries];
  while (stack.length) {
    const u = stack.pop();
    if (seen.has(u)) continue;
    seen.add(u);
    stack.push(...file(u).deps);
  }
  return seen;
}

const rows = [];
const early = [];
for (const p of pages.sort()) {
  const html = readFileSync(p, "utf8");
  const route = "/" + relative(dist, p).replace(/index\.html$/, "").replace(/\.html$/, "");
  const inline = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]).filter((s) => s.trim());
  const renderers = [...html.matchAll(/renderer-url="([^"]+)"/g)].map((m) => m[1]);
  const entries = [
    ...[...html.matchAll(/component-url="([^"]+)"/g)].map((m) => m[1]),
    ...[...html.matchAll(/<script[^>]*\bsrc="(\/_astro\/[^"]+\.js)"/g)].map((m) => m[1]),
  ];
  const framework = closure(renderers);
  for (const u of closure(entries)) if (/\/(preact|jsx-runtime)\.[^/]+\.js$/.test(u)) framework.add(u);
  const app = [...closure([...renderers, ...entries])].filter((u) => !framework.has(u));
  const sum = (urls, k) => urls.reduce((n, u) => n + file(u)[k], 0);
  const inl = Buffer.from(inline.join("\n"));
  const fw = [...framework];
  const r = {
    route,
    islands: (html.match(/<astro-island /g) ?? []).length,
    gzip: { framework: sum(fw, "gzip"), app: sum(app, "gzip"), inline: inline.length ? gz(inl) : 0 },
    brotli: { framework: sum(fw, "brotli"), app: sum(app, "brotli"), inline: inline.length ? br(inl) : 0 },
  };
  r.gzip.total = r.gzip.framework + r.gzip.app + r.gzip.inline;
  r.brotli.total = r.brotli.framework + r.brotli.app + r.brotli.inline;
  rows.push(r);
  const first = [...fw, ...app];
  for (const { what, text, instead } of LATER) {
    const holder = first.find((u) => text.test(file(u).text)) ?? (inline.some((s) => text.test(s)) ? "an inline script" : null);
    if (holder) early.push(`${route} holds ${what} in its first script (${holder}): ${instead}`);
  }
}

if (json) console.log(JSON.stringify(rows, null, 2));
else {
  const kb = (n) => (n / 1024).toFixed(1);
  console.log("route\tislands\tgzip total\tframework\tapp\tinline\tbrotli total");
  for (const r of rows) console.log([r.route, r.islands, kb(r.gzip.total), kb(r.gzip.framework), kb(r.gzip.app), kb(r.gzip.inline), kb(r.brotli.total)].join("\t"));
}

if (check) {
  if (!rows.length) {
    console.error(`script-size: no pages in ${dist}`);
    process.exit(2);
  }
  const kb = (r) => (r.gzip.total / 1024).toFixed(1);
  const limitOf = (r) => LIMITS.find((l) => l.route.test(r.route));
  const problems = [
    ...rows.filter((r) => r.gzip.total > limitOf(r).kb * 1024).map((r) => `${r.route} loads ${kb(r)} KB of script (gzip) before any import(); the limit for ${limitOf(r).pages} is ${limitOf(r).kb} KB`),
    ...early,
  ];
  if (problems.length) {
    console.error(`script-size: ${problems.length} problem(s) in ${rows.length} pages:\n${problems.slice(0, 10).map((p) => `  ${p}`).join("\n")}${problems.length > 10 ? `\n  and ${problems.length - 10} more` : ""}`);
    process.exit(1);
  }
  const largest = LIMITS.flatMap((l) => {
    const r = rows.filter((x) => limitOf(x) === l).reduce((a, x) => (!a || x.gzip.total > a.gzip.total ? x : a), null);
    return r ? [`${l.pages} at most ${kb(r)} of ${l.kb} KB (${r.route})`] : [];
  });
  console.error(`script-size: ${rows.length} pages in budget, gzip: ${largest.join("; ")}.`);
}
