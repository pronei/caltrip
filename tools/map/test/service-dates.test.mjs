// serviceDates (lib/gtfs.mjs) against the invented regional feed, whose range is 2026-11-01 to 2027-01-31.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { openZip, serviceDates } from "../lib/gtfs.mjs";
import { regional } from "./fixture-zip.mjs";

let dir, zip;
before(async () => {
  dir = mkdtempSync(join(tmpdir(), "caltrip-dates-"));
  writeFileSync(join(dir, "rg.zip"), regional());
  zip = await openZip(join(dir, "rg.zip"));
});
after(async () => {
  await zip.close();
  rmSync(dir, { recursive: true, force: true });
});

test("the first Wednesday and Saturday on or after a date, inside the feed", async () => {
  assert.deepEqual(await serviceDates(zip, new Date("2026-11-24T12:00:00Z")), { weekday: "20261125", saturday: "20261128", sunday: "20261129" });
});
test("a Wednesday counts itself", async () => {
  assert.equal((await serviceDates(zip, new Date("2026-11-25T12:00:00Z"))).weekday, "20261125");
});
test("past the feed's end, the last ones inside it", async () => {
  assert.equal((await serviceDates(zip, new Date("2027-06-01T12:00:00Z"))).weekday, "20270127"); // the fixture ends 2027-01-31
  assert.equal((await serviceDates(zip, new Date("2027-06-01T12:00:00Z"))).saturday, "20270130");
});
test("before the feed starts, the first ones inside it", async () => {
  assert.equal((await serviceDates(zip, new Date("2026-01-01T12:00:00Z"))).weekday, "20261104");
});
