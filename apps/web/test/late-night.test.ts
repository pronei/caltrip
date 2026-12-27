import { describe, expect, it } from "vitest";
import { caltrain, caltrainData } from "@caltrip/data/caltrain";
import { heroAt } from "../src/lib/hero";

const name = (id: string) => caltrain.station(id)?.name ?? id;
const fares = { "palo-alto": 8.5 };
const pair = { from: "san-francisco", to: "palo-alto" };
const hero = (iso: string) => heroAt(caltrainData, fares, pair, new Date(iso), name, [102, 176])!;

describe("Now hero at night (docs/screens/now.md › Late night)", () => {
  it("is the normal next train in the evening", () => {
    const h = hero("2026-10-22T17:57:00-07:00");
    expect(h.state).toBe("day");
    expect(h.trip).toMatchObject({ train: 526, eyebrow: undefined, notice: undefined, source: "schedule" });
  });

  it("lets the last train take over at 11:30 PM", () => {
    const h = hero("2026-10-22T23:30:00-07:00");
    expect(h.state).toBe("last");
    expect(h.trip).toMatchObject({ train: 176, departs: "24:05", eyebrow: "Last train tonight", startHref: "/ride/176" });
    expect(h.trip.notice).toBe("This is the last train to Palo Alto tonight. After it, trains run again at 4:55 AM.");
    expect(h.trip.alsoLeaving).toEqual([]);
  });

  it("says when service resumes once the last train has gone, at 12:45 AM", () => {
    const h = hero("2026-10-23T00:45:00-07:00");
    expect(h.state).toBe("resumes");
    expect(h.trip).toMatchObject({ train: 102, departs: "04:55", eyebrow: "Service resumes at 4:55 AM" });
    expect(h.trip.notice).toBe("The last train to Palo Alto left at 12:05 AM. Trains run again at 4:55 AM.");
  });

  it("marks the first train of the morning at 4:30 AM", () => {
    const h = hero("2026-10-23T04:30:00-07:00");
    expect(h.state).toBe("first");
    expect(h.trip).toMatchObject({ train: 102, eyebrow: "First train this morning" });
    expect(h.trip.alsoLeaving!.map((r) => r.train)).toEqual([104, 502]);
  });

  it("waits for the weekend's later first train on Saturday", () => {
    const h = hero("2026-10-24T01:00:00-07:00");
    expect(h.state).toBe("resumes");
    expect(h.trip).toMatchObject({ train: 602, eyebrow: "Service resumes at 7:55 AM" });
  });

  it("names the day when service resumes later than the coming morning (Gilroy on a Friday afternoon)", () => {
    const h = heroAt(caltrainData, {}, { from: "gilroy", to: "san-jose-diridon" }, new Date("2026-12-18T15:00:00-08:00"), name, [])!;
    expect(h.state).toBe("resumes");
    expect(h.trip.eyebrow).toMatch(/^Service resumes Monday at \d+:\d\d AM$/);
    expect(h.trip.notice).toMatch(/Trains run again Monday at \d+:\d\d AM\.$/);
  });
});
