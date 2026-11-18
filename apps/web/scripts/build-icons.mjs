#!/usr/bin/env node
// The site's icons and social image, from the kit's generated logo files (packages/ui/src/brand, made by
// packages/ui/scripts/build-logo.mjs; never drawn here) and its tokens. Writes into public/:
//   favicon.svg            the CT icon (light), as the kit has it
//   apple-touch-icon.png   180px, on the icon's own white ground (iOS fills transparent corners with black)
//   icon-192.png, icon-512.png and site.webmanifest (name, short name, colours from the tokens, display: browser)
//   og.png                 1200×630: the full logo on its own ground, and "Unofficial" in words
// and records what it read and wrote in scripts/icons.lock.json. `--check` (run by `pnpm check`) fails when a source
// has changed since the outputs were made, or an output was changed by hand: run `pnpm --filter @caltrip/web icons`.
//
// The PNGs come from sharp, which Astro already installs. The social image's words are set in Archivo, which sharp
// can't load (its text goes through the system's fonts), so that one image is drawn by the Chromium that
// @playwright/test brings for the e2e suite (`pnpm --filter @caltrip/web exec playwright install chromium`).
import { createHash } from "node:crypto";
import { readFileSync, realpathSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const web = resolve(here, "..");
const root = resolve(web, "../..");
const brand = resolve(root, "packages/ui/src/brand");
const font = resolve(web, "node_modules/@fontsource-variable/archivo/files/archivo-latin-wght-normal.woff2");
const lockPath = resolve(here, "icons.lock.json");
const SOURCES = {
  icon: resolve(brand, "caltrip-icon-light.svg"),
  logo: resolve(brand, "caltrip-logo-light.svg"),
  tokens: resolve(root, "packages/ui/src/tokens/tokens.json"),
  font,
  script: fileURLToPath(import.meta.url),
};
const OUT = ["favicon.svg", "apple-touch-icon.png", "icon-192.png", "icon-512.png", "site.webmanifest", "og.png"].map((f) => resolve(web, "public", f));

const rel = (p) => relative(root, p);
const hash = (buf) => createHash("sha256").update(buf).digest("hex");
const hashes = (paths) => Object.fromEntries(paths.map((p) => [rel(p), hash(readFileSync(p))]));

if (process.argv.includes("--check")) {
  let lock;
  try { lock = JSON.parse(readFileSync(lockPath, "utf8")); } catch { lock = null; }
  const problems = [];
  if (!lock) problems.push(`${rel(lockPath)} is missing`);
  else {
    const now = { ...hashes(Object.values(SOURCES)) };
    for (const [p, h] of Object.entries(now)) if (lock.sources[p] !== h) problems.push(`${p} changed since the icons were made`);
    for (const p of OUT) {
      let h = null;
      try { h = hash(readFileSync(p)); } catch { /* missing */ }
      if (lock.outputs[rel(p)] !== h) problems.push(h ? `${rel(p)} differs from what the script wrote` : `${rel(p)} is missing`);
    }
  }
  if (problems.length) {
    console.error(`icons: out of date:\n  ${problems.join("\n  ")}\nRun \`pnpm --filter @caltrip/web icons\` and commit public/ and scripts/icons.lock.json.`);
    process.exit(1);
  }
  console.log(`icons: ${OUT.length} files match their sources.`);
  process.exit(0);
}

// sharp is Astro's dependency, not ours: resolve it from Astro's own location.
const sharp = createRequire(realpathSync(resolve(web, "node_modules/astro/package.json")))("sharp");
const { chromium } = await import("@playwright/test");

const tokens = JSON.parse(readFileSync(SOURCES.tokens, "utf8"));
const canvas = tokens.color.tokens.find((t) => t.name === "canvas")?.value;
if (!canvas?.light || !canvas?.dark) throw new Error("tokens.json has no canvas colour");

const icon = readFileSync(SOURCES.icon);
const out = (f) => resolve(web, "public", f);
// Rendered large and scaled down, so small sizes keep the rings' edges.
const png = (svg, size) => sharp(svg, { density: 72 * Math.max(1, Math.ceil((size * 2) / 512)) }).resize(size, size);

writeFileSync(out("favicon.svg"), icon);
await png(icon, 180).flatten({ background: "#FFFFFF" }).png({ compressionLevel: 9 }).toFile(out("apple-touch-icon.png"));
await png(icon, 192).png({ compressionLevel: 9 }).toFile(out("icon-192.png"));
await png(icon, 512).png({ compressionLevel: 9 }).toFile(out("icon-512.png"));
writeFileSync(out("site.webmanifest"), JSON.stringify({
  name: "Caltrip",
  short_name: "Caltrip",
  description: "An unofficial rethink of caltrain.com. Not affiliated with Caltrain.",
  start_url: "/",
  display: "browser",
  background_color: canvas.light,
  theme_color: canvas.light,
  icons: [
    { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
    { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
  ],
}, null, 2) + "\n");

// The social image: the logo (800×450, on white) on a white 1200×630 card, and one line in Archivo under it.
const b64 = (buf) => buf.toString("base64");
const html = `<!doctype html><html><head><meta charset="utf-8"><style>
  @font-face { font-family: Archivo; src: url(data:font/woff2;base64,${b64(readFileSync(font))}) format("woff2"); font-weight: 100 900; }
  html, body { margin: 0; width: 1200px; height: 630px; background: #FFFFFF; }
  body { display: flex; flex-direction: column; align-items: center; justify-content: center; font-family: Archivo; }
  img { display: block; width: 880px; height: 495px; margin-top: -24px; }
  p { margin: -36px 0 0; font-size: 34px; line-height: 44px; font-weight: 700; letter-spacing: -0.005em; color: #3f4450; }
</style></head><body>
  <img alt="" src="data:image/svg+xml;base64,${b64(readFileSync(SOURCES.logo))}">
  <p>Unofficial · not affiliated with Caltrain</p>
</body></html>`;
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
  await page.setContent(html);
  await page.evaluate(async () => { await document.fonts.load("700 34px Archivo"); await document.fonts.ready; await document.images[0].decode(); });
  if (!(await page.evaluate(() => document.fonts.check("700 34px Archivo")))) throw new Error("Archivo didn't load for the social image");
  const shot = await page.screenshot({ type: "png" });
  await sharp(shot).png({ compressionLevel: 9 }).toFile(out("og.png"));
} finally {
  await browser.close();
}

writeFileSync(lockPath, JSON.stringify({ note: "Written by scripts/build-icons.mjs; checked by `pnpm check`. Don't edit.", sources: hashes(Object.values(SOURCES)), outputs: hashes(OUT) }, null, 2) + "\n");
console.log(`icons: wrote ${OUT.map((p) => relative(web, p)).join(", ")}`);
