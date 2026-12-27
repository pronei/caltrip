// How a stop's name is cased (lib/names.mjs), on names 511's feed has published.
import assert from "node:assert/strict";
import { test } from "node:test";
import { fixCase, titleCase } from "../lib/names.mjs";

test("a name all in capitals is title-cased, its initialisms and ordinals kept", () => {
  assert.equal(titleCase("UCSF / CHASE CENTER (16TH ST)"), "UCSF / Chase Center (16th St)");
  assert.equal(titleCase("SFO"), "SFO");
  assert.equal(titleCase("OAK"), "OAK");
  assert.equal(titleCase("BAYSHORE NASA STATION"), "Bayshore NASA Station");
  assert.equal(titleCase("CHILDREN'S DISCOVERY MUSEUM STATION"), "Children's Discovery Museum Station");
});
test("a name already in title case has its initialisms put right and nothing else touched", () => {
  assert.equal(fixCase("Ucsf / Chase Center (16th St)"), "UCSF / Chase Center (16th St)");
  assert.equal(fixCase("Sfo"), "SFO");
  assert.equal(fixCase("Oak"), "OAK");
  assert.equal(fixCase("Oak St & 1st Ave"), "Oak St & 1st Ave");
  assert.equal(fixCase("19th Ave & Holloway/Sf State"), "19th Ave & Holloway/SF State");
  assert.equal(fixCase("19TH St Oakland BART"), "19th St Oakland BART");
  assert.equal(fixCase("Mckee Station"), "McKee Station");
  assert.equal(fixCase("Right Of Way/20th St"), "Right of Way/20th St");
  for (const n of ["MacArthur BART", "Judah/La Playa/Ocean Beach", "West Portal/Sloat/St Francis Circle", "San Francisco"]) assert.equal(fixCase(n), n);
});
