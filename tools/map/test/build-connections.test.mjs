// build-connections.mjs on the invented regional feed: `--out` keeps it away from the committed files, `--gtfs-rg` from the network.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { regional } from "./fixture-zip.mjs";

const script = new URL("../build-connections.mjs", import.meta.url).pathname;
let dir, doc, builtCards;
before(() => {
  dir = mkdtempSync(join(tmpdir(), "caltrip-connections-"));
  writeFileSync(join(dir, "rg.zip"), regional());
  const r = spawnSync("node", [script, `--gtfs-rg=${join(dir, "rg.zip")}`, `--out=${dir}`, "--today=2026-11-24"], { encoding: "utf8", env: { ...process.env, TRANSIT_511_API_KEY: "" } });
  assert.equal(r.status, 0, r.stderr);
  doc = JSON.parse(readFileSync(join(dir, "connections.json"), "utf8"));
  builtCards = doc.stations;
});
after(() => rmSync(dir, { recursive: true, force: true }));

test("the file names the feed and both service dates", () => {
  assert.equal(doc.source, "511 SF Bay regional GTFS (operator RG): routes stopping within 350 m of each station on 2026-11-25 and 2026-11-28");
  assert.deepEqual([doc.weekday, doc.saturday], ["20261125", "20261128"]);
});
test("a route is listed with the days it serves the station", () => {
  const cards = builtCards["palo-alto"];
  assert.equal(cards.find((c) => c.name === "SamTrans buses").days, "daily");
  const shuttle = cards.find((c) => c.name === "Commute.org shuttles");
  assert.equal(shuttle.days, "weekends"); // was dropped before
  assert.equal(shuttle.kind, "bus"); // the fixture files it under a rail route type, as 511 does
});
test("each card carries 511's operator id, which the map matches its system by", () => {
  const cards = builtCards["palo-alto"];
  assert.equal(cards.find((c) => c.name === "SamTrans buses").operator, "SM");
  assert.equal(cards.find((c) => c.name === "Commute.org shuttles").operator, "CM");
  for (const list of Object.values(builtCards)) for (const c of list) assert.match(c.operator, /^[A-Z0-9]{2}$/, c.name);
});
test("buses beyond the six drawn are counted", () => {
  const card = builtCards["san-jose-diridon"].find((c) => c.kind === "bus");
  assert.equal(card.more, 2);
  assert.deepEqual(card.routes, ["D1", "D2", "D3", "D4", "D5", "D6"]);
  assert.equal(card.days, "weekdays");
});
