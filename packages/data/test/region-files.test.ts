/**
 * The committed files of every region built by the `region` command. They follow each week's feed, so nothing here
 * pins a count; `region.test.ts` does, on a fixed feed.
 */
import { existsSync, readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import type { RegionNetwork, RegionTimetable } from "@caltrip/data/region";
import { REGIONS } from "../src/core/registry.ts";
import { sourceOf } from "../src/core/sources.ts";
import { tripsOf } from "../src/core/timetable.ts";

const text = (region: string, file: string) => readFileSync(new URL(`../generated/${region}/${file}.json`, import.meta.url), "utf8");
const regions = REGIONS.filter((r) => r.built.length && r.built.every((id) => sourceOf(id)!.source.kind === "url")).map((r) => r.id);

it("are there for Sacramento, and for no region with nothing built", () => {
  expect(regions).toContain("sac");
  for (const r of REGIONS) expect(existsSync(new URL(`../generated/${r.id}/`, import.meta.url)), r.id).toBe(regions.includes(r.id));
});

describe.each(regions)("%s", (region) => {
  const network = JSON.parse(text(region, "network")) as RegionNetwork;
  const timetable = JSON.parse(text(region, "timetable")) as RegionTimetable;

  it("has every built system in both files, from one build that says what it read", () => {
    const { built } = REGIONS.find((r) => r.id === region)!;
    expect(network.systems.map((s) => s.id)).toEqual(built);
    expect(timetable.systems.map((s) => s.id)).toEqual(built);
    expect(timetable.about).toEqual(network.about);
    for (const s of network.about.sources) {
      expect(s).toMatchObject({ url: expect.stringMatching(/^https:/), version: expect.stringMatching(/./), fetchedAt: expect.stringMatching(/^\d{4}-\d\d-\d\dT/) });
      for (const day of [s.start, s.end]) expect(day).toMatch(/^\d{8}$/);
    }
  });
  it("has every station on a line and called by a name with no heading after it", () => {
    for (const { lines, stations } of network.systems) {
      const on = new Set(lines.flatMap((l) => l.stops.map((s) => s.station)));
      expect(stations.filter((s) => !on.has(s.id)).map((s) => s.id)).toEqual([]);
      expect(stations.filter((s) => /\([NSEW]B\)$/i.test(s.name)).map((s) => s.name)).toEqual([]);
      const names = stations.map((s) => `to ${s.name}`);
      for (const d of lines.flatMap((l) => l.directions).filter(Boolean)) expect(names).toContain(d);
    }
  });
  it("has trips only on its lines, between its stations, on calendars it gives", () => {
    timetable.systems.forEach((times, i) => {
      const { lines, stations } = network.systems[i]!;
      const ids = new Set([...lines, ...stations].map((x) => x.id));
      const trips = tripsOf(times);
      expect(trips.length).toBeGreaterThan(0);
      expect(new Set(trips.map((t) => t.id)).size).toBe(trips.length);
      for (const t of trips) expect([t.line, ...t.stops.map((s) => s.stop)].every((id) => ids.has(id)) && t.calendar in times.calendars, t.id).toBe(true);
    });
  });
  it("has a timetable of at most 60 KB gzip for the map to fetch", () => {
    expect(gzipSync(text(region, "timetable")).length).toBeLessThanOrEqual(60 * 1024);
  });
});
