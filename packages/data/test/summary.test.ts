/** What the summary says of a read, on the two synthetic feeds. */
import { expect, it } from "vitest";
import { readSystem } from "../src/core/read.ts";
import { summarize } from "../src/core/summary.ts";
import { commuterEntry, commuterFeed, commuterSource } from "./fixtures/synthetic-commuter.ts";
import { lightRailEntry, lightRailFeed, lightRailSource } from "./fixtures/synthetic-lightrail.ts";

const commuter = readSystem(commuterFeed, commuterEntry, commuterSource);
const lightRail = readSystem(lightRailFeed, lightRailEntry, lightRailSource);

it("says what a commuter feed holds, and that nothing was skipped", () => {
  const km = (commuter.system.lines[0]!.lengthM / 1000).toFixed(1);
  expect(summarize(commuter)).toEqual([
    "system prairie: Prairie Line, rail, America/Chicago, feed synthetic-1, 20260101 to 20261231",
    `line prairie:prairie-line: Prairie Line, stops 4, ${km} km, direction 0 Dogwood, direction 1 Alder`,
    "totals: stops 4 (with platforms 4), trips 4 (with a label 4), patterns 1, calendars 1",
    "fares: zones, adult prices 9, reduced prices 0",
    "nothing skipped",
  ]);
});

it("names every line of a light-rail feed, its flat fare and the call it dropped", () => {
  const lines = summarize(lightRail);
  expect(lightRail.system.lines).toHaveLength(2);
  for (const { id } of lightRail.system.lines) expect(lines.filter((l) => l.startsWith(`line ${id}: `))).toHaveLength(1);
  expect(lines).toContain("fares: flat, adult prices 1, reduced prices 0");
  expect(lightRail.notes).toHaveLength(1);
  expect(lines.at(-1)).toBe(lightRail.notes[0]);
  expect(lines).not.toContain("nothing skipped");
});

it("says so when the feed gives no version, dates or direction names", () => {
  const [line, ...others] = lightRail.system.lines;
  const lines = summarize({ ...lightRail, system: { ...lightRail.system, lines: [{ ...line!, directions: ["", ""] }, ...others] } });
  expect(lines[0]).toBe("system tramway: Harbor Tramway, tram, America/Denver, feed version not given, dates not given");
  expect(lines[1]).toMatch(/direction 0 unnamed, direction 1 unnamed$/);
});

it("counts the reduced prices of every rider category", () => {
  const withFares = (fares: typeof commuter.system.fares) => summarize({ ...commuter, system: { ...commuter.system, fares } });
  expect(withFares({ kind: "zones", adult: { a: 3 }, reduced: { youth: { a: 1, b: 2 }, senior: { a: 1 } } })).toContain("fares: zones, adult prices 1, reduced prices 3");
  expect(withFares({ kind: "flat", adult: 3, reduced: { youth: 1, senior: 1 } })).toContain("fares: flat, adult prices 1, reduced prices 2");
  expect(withFares({ kind: "none" })).toContain("fares: none, adult prices 0, reduced prices 0");
});

it("prints the lines it could not order after what it dropped", () => {
  const lineNotes = ["line x: trip y runs against the line's stop order"];
  expect(summarize({ ...lightRail, lineNotes }).slice(-2)).toEqual([...lightRail.notes, ...lineNotes]);
  expect(summarize({ ...commuter, lineNotes }).slice(-2)).toEqual(["nothing skipped", ...lineNotes]);
});
