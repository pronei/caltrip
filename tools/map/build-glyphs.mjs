// Builds MapLibre glyph PBFs from Archivo, so map labels are set in the same face as the UI.
//
//   pnpm --filter @caltrip/map-tools glyphs   → apps/web/public/map/fonts/<stack>/<start>-<end>.pbf
//
// The static Archivo TTFs come from the upstream repository (Omnibus-Type/Archivo, SIL OFL 1.1) at a pinned commit
// and are checked by SHA-256. fontnik renders every 256-codepoint range the font covers as signed distance fields
// (24 px with a 3 px buffer, what MapLibre expects); ranges without glyphs are skipped. The OFL ships with the output.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join, relative } from "node:path";
import { CACHE, FONT_STACKS, PUBLIC_MAP, REPO } from "./lib/paths.mjs";

const fontnik = createRequire(import.meta.url)("fontnik");
const COMMIT = "211127690e8ff106c36c935f7e5e697114cff103";
const SOURCE = `https://raw.githubusercontent.com/Omnibus-Type/Archivo/${COMMIT}`;
const FILES = {
  "Archivo-SemiBold": ["fonts/ttf/Archivo-SemiBold.ttf", "6598b6ed816158767a7633bdfb01d78daf54cab4cd4d9d3cc0cfd995f4723083"],
  "Archivo-Bold": ["fonts/ttf/Archivo-Bold.ttf", "951a0ebab63b1bb0d90a26c27625bda803d570dace3851fa2f1eea65852d8983"],
  OFL: ["OFL.txt", "108b4e57c9c796d3d38d0428ca7ee39de47ad93187302718d9b2d8864b9b716b"],
};
const OUT = join(PUBLIC_MAP, "fonts");

async function pinned(name) {
  const [path, sha256] = FILES[name];
  const file = join(CACHE, "archivo", COMMIT.slice(0, 12), path.split("/").pop());
  if (!existsSync(file)) {
    const res = await fetch(`${SOURCE}/${path}`);
    if (!res.ok) throw new Error(`${SOURCE}/${path}: HTTP ${res.status}`);
    mkdirSync(join(file, ".."), { recursive: true });
    writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  }
  const buf = readFileSync(file);
  const got = createHash("sha256").update(buf).digest("hex");
  if (got !== sha256) throw new Error(`${path}: SHA-256 ${got} does not match the pinned ${sha256}`);
  return buf;
}

const call = (fn, arg) => new Promise((ok, fail) => fn(arg, (err, out) => (err ? fail(err) : ok(out))));

mkdirSync(OUT, { recursive: true });
writeFileSync(join(OUT, "OFL.txt"), await pinned("OFL"));
for (const stack of FONT_STACKS) {
  const font = await pinned(stack);
  const [face] = await call(fontnik.load, font);
  const ranges = [...new Set(face.points.map((p) => Math.floor(p / 256)))].sort((a, b) => a - b);
  const dir = join(OUT, stack);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  let bytes = 0;
  for (const r of ranges) {
    const pbf = await call(fontnik.range, { font, start: r * 256, end: r * 256 + 255 });
    writeFileSync(join(dir, `${r * 256}-${r * 256 + 255}.pbf`), pbf);
    bytes += pbf.length;
  }
  console.log(`${relative(REPO, dir)}: ${face.family_name} ${face.style_name}, ${face.points.length} glyphs in ${ranges.length} ranges, ${(bytes / 1024).toFixed(0)} KB`);
}
