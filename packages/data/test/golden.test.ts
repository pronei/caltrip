// What the schedule and its origin files came to before the generic core. A failure here means the output changed:
// fix the code, never the golden.
import { describe, expect, it } from "vitest";
import { originFile } from "../src/gtfs/origin.ts";
import { parseGtfs } from "../src/gtfs/parse.ts";
import { createSchedule } from "../src/gtfs/query.ts";
import { caltrainFeed, caltrainFeedWithRiders } from "./fixtures/caltrain-feed.ts";

describe("golden outputs", () => {
  const data = parseGtfs(caltrainFeed, { operator: "CT", fetchedAt: "" });
  const riders = parseGtfs(caltrainFeedWithRiders, { operator: "CT", fetchedAt: "" });

  it("parseGtfs writes the same schedule", async () => {
    await expect(JSON.stringify(data, null, 2) + "\n").toMatchFileSnapshot("./golden/caltrain-fixture.json");
  });

  it("originFile writes the same files, fares included", async () => {
    const files = Object.fromEntries(data.stations.map((s) => [s.id, originFile(data, s.id)]));
    await expect(JSON.stringify(files, null, 2) + "\n").toMatchFileSnapshot("./golden/origin-fixture.json");
  });

  it("the schedule prices every pair the same", () => {
    const s = createSchedule(data);
    expect(data.stations.flatMap((a) => data.stations.map((b) => [a.id, b.id, s.fare(a.id, b.id)]))).toMatchSnapshot();
  });

  it("parseGtfs writes the same schedule for the bigger feed", async () => {
    await expect(JSON.stringify(riders, null, 2) + "\n").toMatchFileSnapshot("./golden/caltrain-riders-fixture.json");
  });

  it("originFile writes the same files for that feed", async () => {
    const files = Object.fromEntries(riders.stations.map((s) => [s.id, originFile(riders, s.id)]));
    await expect(JSON.stringify(files, null, 2) + "\n").toMatchFileSnapshot("./golden/origin-riders-fixture.json");
  });

  it("that feed's schedule prices every pair the same, and refuses the same ones", () => {
    const s = createSchedule(riders);
    const price = (a: string, b: string) => {
      try { return JSON.stringify(s.fare(a, b)); } catch (e) { return `throws: ${(e as Error).message}`; }
    };
    expect(riders.stations.flatMap((a) => riders.stations.map((b) => `${a.id} > ${b.id}: ${price(a.id, b.id)}`))).toMatchSnapshot();
  });
});
