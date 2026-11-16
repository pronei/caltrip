#!/usr/bin/env node
// Script per page in a built `dist/`: inline scripts plus every module an island or <script src> loads
// before any lazy import(), gzip and brotli. "framework" is what the island renderer pulls in (Preact, its hooks,
// compat and the JSX runtime: one `preact` chunk, see astro.config.mjs); "app" is the rest.
// With --max <KB>, exits 1 if any page's gzip total is over it (the budget, ADR 0002), 2 if dist has no pages.
// Usage: node scripts/script-size.mjs [dist] [--json] [--max 70]
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { brotliCompressSync, gzipSync, constants } from "node:zlib";

const args = process.argv.slice(2);
const at = args.indexOf("--max");
const max = at === -1 ? null : Number(args[at + 1]);
if (max !== null && !(Number.isFinite(max) && max > 0)) {
  console.error("script-size: --max takes a size in KB");
  process.exit(2);
}
const dist = args.find((a, i) => !a.startsWith("--") && !(at !== -1 && i === at + 1)) ?? "dist";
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
    cache.set(url, { buf, deps, gzip: gz(buf), brotli: br(buf) });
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
}

if (json) console.log(JSON.stringify(rows, null, 2));
else {
  const kb = (n) => (n / 1024).toFixed(1);
  console.log("route\tislands\tgzip total\tframework\tapp\tinline\tbrotli total");
  for (const r of rows) console.log([r.route, r.islands, kb(r.gzip.total), kb(r.gzip.framework), kb(r.gzip.app), kb(r.gzip.inline), kb(r.brotli.total)].join("\t"));
}

if (max !== null) {
  if (!rows.length) {
    console.error(`script-size: no pages in ${dist}`);
    process.exit(2);
  }
  const over = rows.filter((r) => r.gzip.total > max * 1024);
  const top = rows.reduce((a, r) => (r.gzip.total > a.gzip.total ? r : a));
  if (over.length) {
    console.error(`script-size: ${over.length} of ${rows.length} pages over ${max} KB gzip: ${over.slice(0, 5).map((r) => `${r.route} ${(r.gzip.total / 1024).toFixed(1)}`).join(", ")}${over.length > 5 ? ", …" : ""}`);
    process.exit(1);
  }
  console.error(`script-size: ${rows.length} pages at or under ${max} KB gzip (largest ${top.route} ${(top.gzip.total / 1024).toFixed(1)}).`);
}
