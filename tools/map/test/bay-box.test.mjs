// The Bay box (lib/paths.mjs) holds every place a drawn system reaches, and the corridor the places and search use.
import assert from "node:assert/strict";
import { test } from "node:test";
import { BAY_BBOX, BBOX } from "../lib/paths.mjs";

const inside = ([lon, lat]) => lon >= BAY_BBOX[0] && lon <= BAY_BBOX[2] && lat >= BAY_BBOX[1] && lat <= BAY_BBOX[3];
test("the Bay box holds every place a drawn system reaches", () => {
  for (const p of [[-121.78, 38.018] /* Antioch */, [-122.353, 37.937] /* Richmond */, [-122.51, 37.945] /* Larkspur */, [-122.26, 38.1] /* Vallejo */, [-121.567, 37.004] /* Gilroy */, [-121.9, 37.7] /* Dublin */]) assert.ok(inside(p));
});
test("the Bay box holds the corridor", () => {
  assert.ok(inside([BBOX[0], BBOX[1]]) && inside([BBOX[2], BBOX[3]]));
});
