// What lib/network.mjs wrote for the invented regional feed (test/fixture-zip.mjs) before the generic core. A failure
// here means the output changed: fix the code, never the golden.
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { openZip } from "../lib/gtfs.mjs";
import { readNetwork, searchStops } from "../lib/network.mjs";
import { BBOX } from "../lib/paths.mjs";
import { networkOpts as opts, regional } from "./fixture-zip.mjs";

const here = dirname(fileURLToPath(import.meta.url));

// Plain JSON with a last newline; Node's default serialiser leaves the newline out.
const json = { serializers: [(value) => `${JSON.stringify(value, null, 2)}\n`] };

// The wide feed's options: a hand list that adds (in no order) and removes, and BART's own platform ids.
const wideOpts = {
  ...opts,
  overrides: { add: { "palo-alto": ["rail", "vta", "bart"] }, remove: { millbrae: ["bart"] } },
  bartIds: new Map([["BA:MLBR-1", ["MLBR-1"]], ["BA:MLBR-2", ["MLBR-2"]], ["BA:SBRN", ["SBRN-1", "SBRN-2"]]]),
};

let dir, zip, wideZip;
before(async () => {
  dir = mkdtempSync(join(tmpdir(), "caltrip-golden-"));
  writeFileSync(join(dir, "rg.zip"), regional());
  writeFileSync(join(dir, "rg-wide.zip"), regional({ wide: true }));
  zip = await openZip(join(dir, "rg.zip"));
  wideZip = await openZip(join(dir, "rg-wide.zip"));
});
after(async () => {
  await zip.close();
  await wideZip.close();
  rmSync(dir, { recursive: true, force: true });
});

test("readNetwork writes the same network, timetables and notes", async (t) => {
  const built = await readNetwork(zip, opts);
  t.assert.fileSnapshot(built, join(here, "golden/network-fixture.json"), json);
});
test("searchStops writes the same list", async (t) => {
  const { network } = await readNetwork(zip, opts);
  t.assert.fileSnapshot(searchStops(network, BBOX), join(here, "golden/stops-fixture.json"), json);
});
test("readNetwork writes the same for every operator, route type and short name, with the hand list and BART's own ids", async (t) => {
  const built = await readNetwork(wideZip, wideOpts);
  t.assert.fileSnapshot(built, join(here, "golden/network-wide-fixture.json"), json);
});
test("searchStops writes the same list with VTA's stations in it", async (t) => {
  const { network } = await readNetwork(wideZip, wideOpts);
  t.assert.fileSnapshot(searchStops(network, BBOX), join(here, "golden/stops-wide-fixture.json"), json);
});
