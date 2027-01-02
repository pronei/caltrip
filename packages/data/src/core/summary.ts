/**
 * What a read of one feed found, in plain text for a developer. Build time only: it must not be imported from
 * `src/index.ts`, `network/index.ts` or anything under `apps/web/src`.
 */
import type { FarePolicy, Line, SystemFeed } from "./types.ts";

/** A row each for the system, every line, the totals and the fares, then everything the reader dropped or could not order. */
export function summarize(read: SystemFeed): string[] {
  const { system, trips, calendars, feed, notes, lineNotes } = read;
  const version = feed.version ? `feed ${feed.version}` : "feed version not given";
  const dates = feed.start || feed.end ? `${feed.start || "?"} to ${feed.end || "?"}` : "dates not given";
  const withPlatforms = system.stops.filter((s) => s.platforms?.length).length;
  const labelled = trips.filter((t) => t.label).length;
  return [
    `system ${system.id}: ${system.name}, ${system.mode}, ${system.timezone}, ${version}, ${dates}`,
    ...system.lines.map(lineRow),
    `totals: stops ${system.stops.length} (with platforms ${withPlatforms}), trips ${trips.length} (with a label ${labelled}), patterns ${system.patterns.length}, calendars ${Object.keys(calendars).length}`,
    fareRow(system.fares),
    ...(notes.length ? notes : ["nothing skipped"]),
    ...lineNotes,
  ];
}

function lineRow({ id, name, stops, lengthM, directions }: Line): string {
  const ways = directions.map((d, i) => `direction ${i} ${d || "unnamed"}`).join(", ");
  return `line ${id}: ${name}, stops ${stops.length}, ${(lengthM / 1000).toFixed(1)} km, ${ways}`;
}

function fareRow(fares: FarePolicy): string {
  const count = (prices: number | Record<string, number>): number => (typeof prices === "number" ? 1 : Object.keys(prices).length);
  const adult = fares.kind === "none" ? 0 : count(fares.adult);
  const reduced = fares.kind === "none" ? 0 : Object.values(fares.reduced ?? {}).reduce<number>((n, prices) => n + count(prices), 0);
  return `fares: ${fares.kind}, adult prices ${adult}, reduced prices ${reduced}`;
}
