// Real rows of SacRT's feed January_2027: README.md says how they were cut.
import { readFileSync } from "node:fs";
import { strFromU8, unzipSync } from "fflate";
import type { GtfsFiles } from "../../../src/gtfs/tables.ts";

export const sacrtFeed: GtfsFiles = Object.fromEntries(
  Object.entries(unzipSync(new Uint8Array(readFileSync(new URL("./january-2027-cut.zip", import.meta.url))))).map(([file, bytes]) => [file, strFromU8(bytes)]),
);
