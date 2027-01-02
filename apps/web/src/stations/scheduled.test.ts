import { describe, expect, it } from "vitest";
import { gzipSync } from "node:zlib";
import timetable from "@caltrip/data/generated/sac/timetable.json";
import network from "@caltrip/data/generated/sac/network.json";
import type { ScheduleCalendar } from "@caltrip/data";
import { tripsOf, type RegionTimetable } from "@caltrip/data/region";
import { SITE_REGIONS } from "../lib/region";
import { regionList, regionSchedules } from "../lib/region-network";
import { stationSchedules } from "../lib/stationSchedule";
import type { StationsList } from "../lib/stationsList";
import { covers, nextBoard, ordinaryDay, servicesOn, unusual, type ScheduleFile } from "./scheduled";

const sac = SITE_REGIONS.find((r) => r.prefix === "/sac")!;
const files = regionSchedules(sac);
const at = (local: string) => new Date(`${local}:00-08:00`);
const calls = (timetable as unknown as RegionTimetable).systems.flatMap(tripsOf);

/** [FIXTURE] One line that ends at B, a short run to A, and a calendar for each kind of day with a holiday on Monday the 18th. */
const week = (days: number[], more: object = {}) => ({ days: Array.from({ length: 7 }, (_, d) => days.includes(d)) as ScheduleCalendar["days"], start: "20270103", end: "20270131", added: [] as string[], removed: [] as string[], ...more });
const fixture: ScheduleFile = {
  id: "x", by: "Fixture", timezone: "America/Los_Angeles", feed: { version: "1", start: "20270103", end: "20270131" },
  calendars: { wk: week([0, 1, 2, 3, 4], { removed: ["20270118", "20270120"] }), sa: week([5]), su: week([6], { added: ["20270118"] }) },
  ways: [{ label: "L", said: "L", color: "#000", toward: "B", to: ["B", "A"], times: { wk: [["06:00", 1], ["23:50", 0], ["24:20", 0]], sa: [["08:00", 0]], su: [["09:00", 0]] } }],
};
/** SacRT's own calendars and dates in its feed January_2027, kept here so that a newer feed doesn't change what these days say. */
const january: ScheduleFile = {
  ...fixture, by: "SacRT", feed: { version: "January_2027", start: "20270103", end: "20270403" },
  calendars: { 1: week([0, 1, 2, 3, 4], { end: "20270403", removed: ["20270118"] }), 6: week([5], { end: "20270403" }), 7: week([6], { end: "20270403", added: ["20270118"] }) },
  ways: [{ ...fixture.ways[0]!, times: { 1: [["05:03", 0]], 6: [["05:18", 0]], 7: [["05:18", 0]] } }],
};
const next = (local: string, each = 3) => nextBoard(fixture, at(local), each).ways[0]!;

describe("the day's service, in SacRT's schedule", () => {
  const runs = (date: string) => servicesOn(january, date);
  it("is the weekday's, the Saturday's and the Sunday's on ordinary days", () => {
    expect(runs("2027-01-06")).toEqual(["1"]);
    expect(runs("2027-01-09")).toEqual(["6"]);
    expect(runs("2027-01-10")).toEqual(["7"]);
    for (const d of ["2027-01-06", "2027-01-09", "2027-01-10"]) expect(unusual(january, d)).toBeUndefined();
  });
  it("is the Sunday's on Monday, January 18, and says so", () => {
    expect(runs("2027-01-18")).toEqual(["7"]);
    expect(unusual(january, "2027-01-18")).toBe("sunday");
    expect(nextBoard(january, at("2027-01-18T12:00"), 3).unusual).toBe("sunday");
  });
  it("is none the day before the feed starts and the day after it ends", () => {
    expect([covers(january, "2027-01-02"), covers(january, "2027-01-03"), covers(january, "2027-04-03"), covers(january, "2027-04-04")]).toEqual(["before", "in", "in", "after"]);
    for (const d of ["2027-01-02", "2027-04-04"]) expect(runs(d)).toEqual([]);
    const before = nextBoard(january, at("2027-01-02T12:00"), 3), after = nextBoard(january, at("2027-04-04T12:00"), 3);
    expect(before.covers).toBe("before");
    expect(before.ways.every((w) => !w.rows.length && w.next)).toBe(true);
    expect(after.covers).toBe("after");
    expect(after.ways.every((w) => !w.rows.length && !w.next)).toBe(true);
  });
});

describe("nextBoard", () => {
  it("has the rest of the day's trains, one still in its own minute, each with where it goes", () => {
    expect(next("2027-01-06T05:00").rows.map((r) => [r.departs, r.to])).toEqual([["06:00", "A"], ["23:50", "B"], ["24:20", "B"]]);
    expect(nextBoard(fixture, new Date("2027-01-06T06:00:40-08:00"), 1).ways[0]!.rows[0]!.departs).toBe("06:00");
    expect(next("2027-01-06T06:01", 1).rows[0]!.departs).toBe("23:50");
  });
  it("after midnight shows last night's service first, then the new day's", () => {
    expect(next("2027-01-08T00:10").rows.map((r) => r.departs)).toEqual(["24:20", "06:00", "23:50"]);
    expect(next("2027-01-09T00:10").rows.map((r) => r.departs)).toEqual(["24:20", "08:00"]);
  });
  it("after the last one names the first of the next day with service", () => {
    const sat = next("2027-01-09T09:00");
    expect(sat.rows).toEqual([]);
    expect(sat.next).toMatchObject({ departs: "09:00", to: "B", departsAt: at("2027-01-10T09:00").getTime() });
  });
  it("tells a day without service from one that runs another day's", () => {
    expect(unusual(fixture, "2027-01-20")).toBe("none");
    expect(unusual(fixture, "2027-01-18")).toBe("sunday");
    expect(unusual(fixture, "2027-01-19")).toBeUndefined();
  });
  it("takes an ordinary day near a date, never a holiday or one outside the schedule", () => {
    expect(ordinaryDay(fixture, "weekday", "2027-01-20")).toBe("2027-01-27");
    expect(ordinaryDay(fixture, "sunday", "2027-06-01")).toBe("2027-01-31");
    expect(ordinaryDay(fixture, "saturday", "2026-12-01")).toBe("2027-01-09");
  });
});

describe("each station's departures file", () => {
  const closed = network.systems.flatMap((s) => s.stations.filter((x) => "noBoarding" in x).map((x) => x.id));
  it("is there for every station a rider can board at", () => {
    const all = network.systems.flatMap((s) => s.stations.map((x) => x.id));
    expect([...files.keys()].sort()).toEqual(all.filter((id) => !closed.includes(id)).sort());
  });
  it("has every departure of the timetable once, and no trip's last stop", () => {
    const leaving = calls.flatMap((t) => t.stops.slice(0, -1)).filter((s) => !closed.includes(s.stop)).length;
    expect([...files.values()].flatMap((f) => f.ways.flatMap((w) => Object.values(w.times))).reduce((n, t) => n + t.length, 0)).toBe(leaving);
  });
  it("is in order, goes where its trips go, and is under 15 KB gzip", () => {
    for (const f of files.values()) {
      expect(gzipSync(JSON.stringify(f)).length, f.id).toBeLessThan(15 * 1024);
      for (const w of f.ways) for (const times of Object.values(w.times)) {
        expect(times.map(([t]) => t)).toEqual(times.map(([t]) => t).sort());
        for (const [, to] of times) expect(w.to[to]).toBeTruthy();
      }
    }
  });
  it("has a way for each line and direction that leaves the station, so one only at a line's end and at a one-way stop", () => {
    const pairs = new Map<string, Set<string>>();
    for (const t of calls) for (const { stop } of t.stops.slice(0, -1)) pairs.set(stop, (pairs.get(stop) ?? new Set()).add(`${t.line}|${t.direction}`));
    for (const [id, f] of files) expect(f.ways.length, id).toBe(pairs.get(id)!.size);
    const one = [...files.values()].filter((f) => f.ways.length === 1).map((f) => f.id);
    for (const l of network.systems[0]!.lines) expect(files.get(l.stops[0]!.station)!.ways.filter((w) => w.label === l.name), l.id).toHaveLength(1);
    expect(one.length).toBeGreaterThan(0);
  });
  it("names a train by where it ends, short of the line's end too", () => {
    const short = calls.find((t) => t.stops.at(-1)!.stop !== calls.find((x) => x.line === t.line && x.direction === t.direction)!.stops.at(-1)!.stop);
    const { stop, departs } = short!.stops[0]!, f = files.get(stop)!;
    const end = regionList(sac).stations.find((x) => x.id === short!.stops.at(-1)!.stop)!.name;
    expect(f.ways.some((w) => w.times[short!.calendar]?.some(([at, to]) => at === departs && w.to[to] === end))).toBe(true);
  });
  it("keeps two systems of one region apart (a made-up region)", () => {
    const list = { lines: ["a:l", "b:l"].map((id) => ({ id, system: id[0], label: id, said: id, color: "" })), stations: ["a:x", "a:y", "b:x", "b:y"].map((id) => ({ id, name: id })) } as unknown as StationsList;
    const system = (id: string) => ({ id, timezone: "America/Los_Angeles", calendars: {}, patterns: [{ line: `${id}:l`, direction: 0 as const, stops: [`${id}:x`, `${id}:y`], departs: [0, 5], trips: { c: [["1", "06:00"] as [string, string]] } }] });
    const about = { sources: ["a", "b"].map((s) => ({ system: s, version: s, start: "", end: "" })) };
    const made = stationSchedules({ timetable: { about, systems: [system("a"), system("b")] } as unknown as RegionTimetable, list, ways: new Map([["a:l", ["y", "x"]], ["b:l", ["y", "x"]]]), closed: new Set() });
    expect([...made].map(([id, f]) => [id, f.feed.version, f.ways.length])).toEqual([["a:x", "a", 1], ["b:x", "b", 1]]);
  });
});
