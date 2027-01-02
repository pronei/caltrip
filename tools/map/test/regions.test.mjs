// What build-tiles and build-places make for a region (lib/paths.mjs › regionFiles): the Bay's under the names it always
// had, another region's under its id, and a box with room around every station.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { test } from "node:test";
import { REGIONS } from "../../../packages/data/src/core/registry.ts";
import { arg, BAY_BBOX, BBOX, regionFiles, REPO } from "../lib/paths.mjs";

const at = (file) => relative(REPO, file);
const built = REGIONS.filter((r) => r.built.length);

test("without a region it is the Bay, under the names production and the site read", () => {
  const { tiles, places } = regionFiles();
  assert.deepEqual(regionFiles(undefined).id, "bay");
  assert.deepEqual([tiles.box, places.box], [BAY_BBOX, BBOX]);
  assert.deepEqual([tiles.hosted, tiles.dev, places.file].map(at), ["tools/map/dist/caltrain-corridor.pmtiles", "apps/web/public/map/dev.pmtiles", "apps/web/public/places/places.json"]);
  assert.deepEqual([tiles.raw("20261125", "7-14"), places.raw("20261125", "7-14")], ["protomaps-20261125-bay-z7-14.pmtiles", "protomaps-20261125-z7-14.pmtiles"]);
});
test("another region's files are named by its id, in its own box", () => {
  const { tiles, places } = regionFiles("sac"), box = REGIONS.find((r) => r.id === "sac").bbox;
  assert.deepEqual([tiles.box, places.box], [box, box]);
  assert.deepEqual([tiles.hosted, tiles.dev, places.file].map(at), ["tools/map/dist/sac.pmtiles", "apps/web/public/map/dev-sac.pmtiles", "apps/web/public/sac/places/places.json"]);
});
test("no two regions write the same file", () => {
  const files = built.flatMap((r) => { const { tiles, places } = regionFiles(r.id); return [tiles.hosted, tiles.dev, places.file]; });
  assert.equal(new Set(files).size, files.length);
});
test("a region that isn't there, or has nothing built, is refused by name", () => {
  for (const id of ["la", "mars", ""]) assert.throws(() => regionFiles(id), /expected one of bay, sac/);
});
test("a region is read either way round, and one named without a value is refused, never taken for the Bay", () => {
  const read = (...args) => arg("region", ["node", "x", ...args]);
  assert.deepEqual([read("--region=sac"), read("--region", "sac"), read("--dev")], ["sac", "sac", undefined]);
  for (const args of [["--region"], ["--region="], ["--region", "--dev"]]) assert.throws(() => read(...args), /--region=/);
});
test("every station of a region is at least 2 km inside its tiles' box", () => {
  for (const r of built) {
    const { tiles: { box }, places } = regionFiles(r.id);
    for (const s of places.own()) {
      const east = 111.195 * Math.cos((s.lat * Math.PI) / 180);
      const room = Math.min((s.lon - box[0]) * east, (box[2] - s.lon) * east, (s.lat - box[1]) * 111.195, (box[3] - s.lat) * 111.195);
      assert.ok(room >= 2, `${s.name} is ${room.toFixed(1)} km from the edge of ${r.name}'s box: widen it in the registry`);
    }
  }
});
test("the tiles workflow offers every region, and its dry run builds them all", () => {
  const workflow = readFileSync(join(REPO, ".github/workflows/tiles.yml"), "utf8"), ids = built.map((r) => r.id);
  assert.ok(workflow.includes(`options: [${ids.join(", ")}]`));
  assert.ok(workflow.includes(JSON.stringify(ids).replaceAll(",", ", ")));
});
