// The chosen pictures as they are committed: each credit is whole, each file is the size the pane reserves for it.
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { test } from "node:test";
import sharp from "sharp";

const WEB = new URL("../../../apps/web/", import.meta.url);
const json = (url) => JSON.parse(readFileSync(url, "utf8"));
const chosen = json(new URL("../stations.json", import.meta.url));
const written = json(new URL("src/stations/photos.json", WEB));
const LICENCE = /^(Public domain|CC0|CC BY(-SA)? [234]\.[05])$/;

test("every chosen picture has what its credit needs", async () => {
  assert.ok(Object.keys(written).length >= 5, "the five chosen with the owner, at least");
  for (const [id, p] of Object.entries(written)) {
    assert.ok(p.by, `${id}: an author`);
    assert.match(p.licence, LICENCE, id);
    if (p.licence === "Public domain") assert.match(p.licenceUrl, /^(https:\/\/creativecommons\.org\/.*)?$/, id);
    else assert.match(p.licenceUrl, /^https:\/\/creativecommons\.org\//, id);
    assert.match(p.page, /^https:\/\/commons\.wikimedia\.org\/wiki\/File:/, id);
    assert.ok(p.alt.length >= 20, `${id}: says what it shows`);
    assert.doesNotMatch(p.alt, /^(a )?(photo|picture|image) of/i, id);
    const file = new URL(`public${p.src}`, WEB);
    const { width, height, format } = await sharp(readFileSync(file)).metadata();
    assert.deepEqual([format, width, height], ["webp", 960, 540], id);
    assert.ok(statSync(file).size <= 140 * 1024, `${id}: ${statSync(file).size} bytes`);
  }
});

test("the hand list and what was written agree", () => {
  assert.deepEqual(Object.keys(written).sort(), Object.keys(chosen).sort());
  for (const [id, { file, alt }] of Object.entries(chosen)) {
    assert.equal(written[id].alt, alt, id);
    assert.equal(decodeURIComponent(written[id].page.split("/wiki/File:")[1]).replaceAll("_", " "), file, id);
  }
  const files = readdirSync(new URL("public/stations/photos/", WEB)).map((f) => `/stations/photos/${f}`);
  assert.deepEqual(files.sort(), Object.values(written).map((p) => p.src).sort(), "no picture without an entry");
});
