// The tip under Now's hero shows only when it says something the list doesn't (docs/screens/now.md › The hero, WP14 #108).
import { describe, expect, it } from "vitest";
import { tipFor, type TipTrip } from "../src/lib/hero";

// The scenario's evening: 526 Express 6:20 → 6:59, then 154 Local 6:25 → 7:14 and 428 Limited 6:48 → 7:29.
const evening: TipTrip = {
  departs: "18:20", arrives: "18:59",
  alsoLeaving: [
    { departs: "18:25", arrives: "19:14", service: "local" },
    { departs: "18:48", arrives: "19:29", service: "limited" },
  ],
};

describe("tipFor", () => {
  it("is absent when the hero arrives first and runs on time", () => {
    expect(tipFor(evening)).toBeNull();
    expect(tipFor({ ...evening, delayMinutes: 0 })).toBeNull();
  });

  it("names a later train that arrives first", () => {
    const local = { departs: "18:15", arrives: "19:10" };
    const tip = tipFor({ ...local, alsoLeaving: [{ departs: "18:20", arrives: "18:59", service: "express" }, { departs: "18:25", arrives: "19:14", service: "local" }] });
    expect(tip).toEqual({ kind: "later", hero: "18:15", backup: { departs: "18:20", service: "express", arrives: "18:59", delayed: false, first: true } });
  });

  it("counts live delays on the later train", () => {
    const tip = tipFor({ departs: "18:15", arrives: "19:10", alsoLeaving: [{ departs: "18:20", arrives: "18:59", delayMinutes: 15, service: "express" }] });
    expect(tip).toBeNull();
  });

  it("says when the hero is late, with the train that now gets there first", () => {
    expect(tipFor({ ...evening, delayMinutes: 20 })).toMatchObject({ kind: "late", lateBy: 20, heroArrives: "19:19", backup: { departs: "18:25", arrives: "19:14", first: true } });
    expect(tipFor({ ...evening, delayMinutes: 8 })).toMatchObject({ kind: "late", lateBy: 8, heroArrives: "19:07", backup: null });
  });

  it("offers the next running train when the hero is cancelled", () => {
    expect(tipFor(evening, true)).toMatchObject({ kind: "cancelled", backup: { departs: "18:25", first: true } });
    expect(tipFor(evening, true, [true, false])).toMatchObject({ kind: "cancelled", backup: { departs: "18:48" } });
    expect(tipFor({ ...evening, alsoLeaving: [] }, true)).toBeNull();
  });
});
