// Why a pair has no train to show, and which days a list is for, from the published calendars alone.
import { describe, expect, it } from "vitest";
import { originFile, pairSource, tripsOn } from "@caltrip/data";
import { caltrainData } from "@caltrip/data/caltrain";
import { whyNone } from "../src/lib/no-direct";
import { PICKER_STATIONS } from "../src/lib/schedule";
import { weekdayFrom } from "../src/lib/trips";

const src = (id: string) => pairSource(originFile(caltrainData, id));
const DIRIDON = "san-jose-diridon";
const why = (from: string, to: string, at: string) => whyNone(src(from), { from, to }, at, PICKER_STATIONS, src(DIRIDON));
const SATURDAY = "2026-12-26T20:23:00-08:00", TUESDAY = "2026-12-29T12:00:00-08:00";

describe("why a pair has no train", () => {
  it("says no direct train only when none runs on any day, and never sends a rider to change where they are going", () => {
    const served = PICKER_STATIONS.filter((x) => !x.unserved);
    const via = src(DIRIDON);
    for (const a of served) {
      const from = src(a.id);
      const reaches = new Set(from.trains.flatMap((t) => t.stops.slice(1).map((s) => s.stationId)));
      for (const b of served) {
        if (a.id === b.id) continue;
        const w = whyNone(from, { from: a.id, to: b.id }, SATURDAY, PICKER_STATIONS, via), said = `${w.title} ${w.body}`;
        expect(/No direct train/.test(said), `${a.id} > ${b.id}`).toBe(!reaches.has(b.id));
        if (a.id === DIRIDON || b.id === DIRIDON) expect(said).not.toMatch(/Change at/);
        if (w.kind === "change") expect(w.legs).toEqual([{ from: a.id, to: DIRIDON }, { from: DIRIDON, to: b.id }]);
      }
    }
  }, 30_000); // every pair on the line
  it("a holiday is just today, not weekends", () => {
    expect(why("gilroy", DIRIDON, "2026-12-25T12:00:00-08:00").body).toBe("No trains today. Next: Monday 5:52 AM.");
  });
  it("the other way round: Broadway has none on weekdays", () => {
    expect(why("broadway", "palo-alto", TUESDAY).body).toBe("No trains on weekdays. Next: Friday 8:19 AM."); // New Year's Day
  });
  it("with a change, says the days of whichever leg has none today", () => {
    expect(why("san-francisco", "gilroy", SATURDAY).body).toBe("Change at San Jose Diridon. San Jose Diridon to Gilroy: no trains on weekends. Next: Monday 4:23 PM.");
    expect(why("san-francisco", "gilroy", TUESDAY)).toMatchObject({ body: "Change at San Jose Diridon.", legsToday: true });
  });
  it("no change makes a trip between weekend-only and weekday-only stations", () => {
    expect(why("broadway", "gilroy", SATURDAY)).toMatchObject({ kind: "none", legs: [] });
  });
});

describe("the timetable's Weekdays", () => {
  it("is the next ordinary weekday: today on one, never a holiday or a modified day", () => {
    const sf = src("san-francisco");
    expect(weekdayFrom(sf, SATURDAY)).toBe("2026-12-28");
    expect(weekdayFrom(sf, TUESDAY)).toBe("2026-12-29");
    expect(weekdayFrom(sf, "2026-12-24T12:00:00-08:00")).toBe("2026-12-28"); // the 24th is modified, the 25th a holiday
    expect(tripsOn(sf, "san-francisco", "palo-alto", "2026-12-28").some((d) => d.service === "express")).toBe(true);
  });
});
