import { readdirSync, readFileSync } from "node:fs";
import { expect, it } from "vitest";

const source = (file: string) => readFileSync(new URL(`../src/core/${file}`, import.meta.url), "utf8");

it.each(["types.ts", "read.ts", "fares.ts", "read-fares.ts", "geo.ts", "summary.ts", "timetable.ts"])("core/%s has no word that belongs to one agency", (file) => {
  expect(source(file)).not.toMatch(/caltrain|\bnb\b|\bsb\b|express|limited|south-county/i);
});

it("keeps one agency's parser out of the core", () => {
  for (const file of readdirSync(new URL("../src/core/", import.meta.url))) expect(source(file), file).not.toMatch(/gtfs\/parse/);
});
