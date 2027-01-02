// The station photos: reads the list kept by hand (stations.json), asks Wikimedia Commons for each new picture and
// what its credit needs, crops it to 16:9 and writes it where the station's pane finds it. Asks only for what changed,
// one request a second. `pnpm photos`; how to add or take one down is in README.md.
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import sharp from "sharp";
import { authorOf, cropTo, licenceOf, srcOf, yearOf } from "./credit.mjs";

const WEB = new URL("../../apps/web/", import.meta.url), LIST = new URL("src/stations/photos.json", WEB);
const WIDTH = 960, HEIGHT = 540, MOST_BYTES = 140 * 1024;
const json = (url) => JSON.parse(readFileSync(url, "utf8"));
const fileOf = (src) => new URL(`public${src}`, WEB);
const pageOf = (file) => `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(file.replaceAll(" ", "_"))}`;

let last = 0;
/** One request a second, and none after Commons asks us to slow down: a run can be started again where it stopped. */
async function ask(url) {
  const wait = last + 1000 - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  last = Date.now();
  const r = await fetch(url, { headers: { "user-agent": "caltrip-photos/1" } });
  if (r.status === 429) throw Object.assign(new Error(`Commons asks us to slow down; try again in ${r.headers.get("retry-after") ?? "a few hundred"} seconds`), { stop: true });
  if (!r.ok) throw new Error(`${new URL(url).host} answered ${r.status}`);
  return r;
}

/** What Commons knows about each file, by its title; 50 to a request, the most it takes. */
async function infoOf(files) {
  const info = new Map();
  for (let i = 0; i < files.length; i += 50) {
    const query = new URLSearchParams({
      action: "query", format: "json", formatversion: "2", prop: "imageinfo", iiprop: "url|extmetadata", iiurlwidth: "1920",
      iiextmetadatafilter: "Artist|LicenseShortName|LicenseUrl|DateTimeOriginal", titles: files.slice(i, i + 50).map((f) => `File:${f}`).join("|"),
    });
    const { query: found } = await (await ask(`https://commons.wikimedia.org/w/api.php?${query}`)).json();
    for (const p of found.pages) if (p.imageinfo) info.set(p.title.slice("File:".length), p.imageinfo[0]);
  }
  return info;
}

async function cropped(bytes, focus) {
  const picture = sharp(bytes), { width, height } = await picture.metadata();
  const small = picture.extract(cropTo(width, height, focus)).resize(WIDTH, HEIGHT, { fit: "fill" });
  for (let quality = 80; quality >= 40; quality -= 5) {
    const out = await small.clone().webp({ quality, effort: 6 }).toBuffer();
    if (out.length <= MOST_BYTES) return out;
  }
  throw new Error("it is over 140 KB even at quality 40");
}

const chosen = json(new URL("stations.json", import.meta.url)), before = json(LIST), after = {}, failed = [];
const same = (id) => before[id]?.page === pageOf(chosen[id].file) && String(before[id].focus) === String(chosen[id].focus) && existsSync(fileOf(before[id].src));
const wanted = Object.keys(chosen).filter((id) => !same(id));
mkdirSync(fileOf("/stations/photos/"), { recursive: true });

const info = wanted.length ? await infoOf(wanted.map((id) => chosen[id].file)) : new Map();
let stopped = false;
for (const [id, { file, alt, focus }] of Object.entries(chosen)) {
  if (!wanted.includes(id)) { after[id] = { ...before[id], alt }; continue; }
  try {
    if (stopped) throw new Error("not asked for");
    const found = info.get(file);
    if (!found) throw new Error(`Commons has no file called "${file}"`);
    const meta = found.extmetadata, year = yearOf(meta.DateTimeOriginal?.value), src = srcOf(id);
    const entry = { src, alt, by: authorOf(meta.Artist?.value), ...licenceOf(meta), page: pageOf(file), ...(year && { year }), ...(focus && { focus }) };
    const bytes = await cropped(Buffer.from(await (await ask(found.thumburl ?? found.url)).arrayBuffer()), focus);
    writeFileSync(fileOf(src), bytes);
    after[id] = entry;
    console.log(`${id}: ${entry.by}, ${entry.licence}${year ? `, ${year}` : ""}, ${Math.round(bytes.length / 1024)} KB`);
  } catch (e) {
    stopped ||= Boolean(e.stop);
    failed.push(id);
    if (before[id]) after[id] = before[id]; // what it had stays until there is something to put in its place
    console.error(`${id}: ${e.message}`);
  }
}
for (const [id, { src }] of Object.entries(before)) if (!chosen[id]) { rmSync(fileOf(src), { force: true }); console.log(`${id}: taken down`); }
writeFileSync(LIST, `${JSON.stringify(after, null, 2)}\n`);
console.log(`${Object.keys(after).length} photos, ${wanted.length - failed.length} new${failed.length ? `, ${failed.length} not written` : ""}`);
process.exitCode = failed.length ? 1 : 0;
