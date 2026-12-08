import { readFileSync } from "node:fs";
import type { NetworkSystemStatus, NetworkVehicle, PositionSourceKind } from "@caltrip/data/live/browser";
import { SYSTEMS, type SystemId } from "@caltrip/data/network";
import type { TrainMarkState } from "@caltrip/ui";
import type { ReactElement } from "react";
import { describe, expect, it } from "vitest";
import { AGEING_SECONDS, netMarkState } from "../chips";
import { legendFor } from "./systemKeys";

const base = { solo: false, interchangeNames: [] as string[] };
// The positions notes the pane already gives (lib/positions.ts positionsNote; BayMap.tsx's scenario note).
const TIMETABLE = "Train positions are estimated from the published timetable; 511 has none right now.";
const SCENARIO = "Train positions are estimated from the published timetable, replayed from 5:57 PM on Thursday, Oct 22. Delays and boarding come from the illustrative fixture.";
const row = (o: Partial<NetworkSystemStatus>): NetworkSystemStatus => ({ system: "bart", feed: "bart", positions: "estimated", asOf: "2026-12-01T17:57:00-08:00", stale: false, vehicles: 38, ...o });

describe("each system's key", () => {
  it("BART's key shows the one mark it can ever have", () => {
    expect(legendFor("bart", base).marks.map((m) => m.label)).toEqual(["Estimated: BART publishes stop times, not positions"]);
  });
  it("Caltrain's key holds the services and the station marks", () => {
    const l = legendFor("caltrain", base);
    expect(l.services).toBeTruthy();
    expect(l.stops!.map((s) => s.label)).toEqual(["Stop", "Express stop", "Change here", "Change here, to several"]);
  });
  it("the change line comes from the data", () => {
    expect(legendFor("vta", { ...base, interchangeNames: ["Mountain View", "Tamien", "San Jose Diridon"] }).stops!.at(-1)!.label)
      .toBe("Change for Caltrain at Mountain View, Tamien and San Jose Diridon");
  });
  it("each system's marks are the ones it can ever show", () => {
    const marks = (id: Parameters<typeof legendFor>[0]) => legendFor(id, base).marks.map((m) => m.label);
    expect(marks("caltrain")).toEqual(["Reported", "Getting old", "Estimated", "From the timetable"]);
    expect(marks("vta")).toEqual(["Reported", "Getting old"]);
    expect(marks("muni")).toEqual(["Reported", "Getting old"]);
    expect(marks("ferry")).toEqual(["Reported", "Getting old"]);
    expect(marks("rail")).toEqual(["Reported", "Getting old"]);
  });
  it("each key's marks are exactly the ones the map can draw for that system, from what the service sends", () => {
    // What the live service sends as each system's trains' `source` (services/live/internal/netview): Caltrain's are
    // reported, estimated from stop times, or the timetable's (network.go › caltrain, the one place a timetable source
    // is set); every other system's are what its feed gives by DefaultPositions (types.go), never the timetable's.
    const netview = new URL("../../../../../services/live/internal/netview/", import.meta.url);
    const network = readFileSync(new URL("network.go", netview), "utf8");
    const from = network.indexOf("func (b *Builder) caltrain("), to = network.indexOf("\nfunc ", from + 1);
    const timetabled = [...network.matchAll(/SourceTimetable/g)].map((m) => m.index!);
    expect(timetabled.length, "the service sets a timetable source somewhere").toBeGreaterThan(0);
    for (const at of timetabled) expect(at > from && at < to, "a timetable source is set only for Caltrain").toBe(true);
    const defaults = /DefaultPositions = map\[string\]string\{([^}]*)\}/.exec(readFileSync(new URL("types.go", netview), "utf8"))![1];
    const sent: Partial<Record<SystemId, PositionSourceKind[]>> = { caltrain: ["reported", "estimated", "timetable"] };
    for (const [, id, kind] of defaults.matchAll(/"(\w+)":\s*Positions(Reported|Estimated)/g)) sent[id as SystemId] = [kind.toLowerCase() as PositionSourceKind];
    expect(Object.keys(sent).sort()).toEqual([...SYSTEMS].sort());

    // Each source as the map draws it (chips.ts › netMarkState), from a report just in to one past "getting old".
    const NOW = Date.parse("2026-12-01T17:57:00-08:00");
    const drawn = (id: SystemId) => new Set(sent[id]!.flatMap((source) => [0, AGEING_SECONDS + 1].map((s) => {
      const v = { id: "x", system: id, line: "x", alongM: 0, asOf: new Date(NOW - s * 1000).toISOString(), source, provenance: "live" } as NetworkVehicle;
      return netMarkState(v, NOW);
    })));
    const keyed = (id: SystemId) => new Set(legendFor(id, base).marks.map((m) => (m.mark as ReactElement<{ state: TrainMarkState }>).props.state));
    for (const id of SYSTEMS) expect([...keyed(id)].sort(), id).toEqual([...drawn(id)].sort());
  });
  it("names its stops in its own words, with no change line where it meets no Caltrain station", () => {
    expect(legendFor("bart", { ...base, interchangeNames: ["Millbrae"] }).stops!.map((s) => s.label)).toEqual(["BART station", "Change for Caltrain at Millbrae"]);
    expect(legendFor("rail", { ...base, interchangeNames: ["Santa Clara", "San Jose Diridon"] }).stops!.at(-1)!.label).toBe("Change for Caltrain at Santa Clara and San Jose Diridon");
    const muni = legendFor("muni", base);
    expect(muni.stopsHead).toBe("Stops");
    expect(muni.stops!.map((s) => s.label)).toEqual(["Muni Metro stop"]);
    const ferry = legendFor("ferry", base);
    expect([ferry.linesHead, ferry.marksHead]).toEqual(["Routes", "Boats"]);
    expect(ferry.stops!.map((s) => s.label)).toEqual(["Ferry terminal"]);
  });
  it("lists its lines, and says they take their own colours while it is the only system on", () => {
    const l = legendFor("bart", { ...base, lines: [{ name: "Yellow", color: "#ffff33" }, { name: "Blue", color: "#0099cc" }] });
    expect(l.lines!.map((x) => x.name)).toEqual(["Yellow", "Blue"]);
    expect(l.linesNote).toBe("Each in its own colour while BART is the only system on.");
    expect(legendFor("caltrain", base).linesNote).toBeUndefined();
  });
  it("says its lines are in their own colours now while it is the only system on", () => {
    const l = legendFor("bart", { ...base, solo: true, lines: [{ name: "Yellow", color: "#ffff33" }] });
    expect(l.linesNote).toBe("Each in its own colour now: BART is the only system on.");
    expect(legendFor("rail", { ...base, solo: true, lines: [{ name: "ACE", color: "#8b2a8b" }] }).linesNote).toBe("Each in its own colour now: Regional rail is the only system on.");
  });
  it("its last line is how often the service asks, in the service's own figure", () => {
    expect(legendFor("bart", { ...base, status: row({ everySeconds: 30 }) }).how).toBe("BART’s stop times, about every 30 seconds");
    expect(legendFor("bart", { ...base, status: row({}), replay: true }).how).toBe("A replayed 511 recording, on its clock");
    expect(legendFor("vta", { ...base, status: row({ system: "vta", feed: "511", positions: "reported", everySeconds: undefined }) }).how).toBe("Positions from 511");
    expect(legendFor("caltrain", { ...base, status: row({ system: "caltrain", feed: "511", positions: "reported", everySeconds: 60 }), positions: TIMETABLE }).how).toBe("Positions from 511, about every minute");
  });
  it("without a row from the service, the last line claims no 511 figure", () => {
    // Caltrain says what its trains' positions note says: the timetable's words, or the labelled scenario's.
    expect(legendFor("caltrain", { ...base, positions: TIMETABLE }).how).toBe(TIMETABLE);
    expect(legendFor("caltrain", { ...base, positions: SCENARIO }).how).toBe(SCENARIO);
    expect(legendFor("bart", base).how).toBe("No live data right now");
    expect(legendFor("ferry", { ...base, replay: true }).how).toBe("No live data right now");
  });
  it("while the stream is still connecting, the last line says live data is on its way, and no key says there is none", () => {
    expect(legendFor("bart", { ...base, heard: "waiting" }).how).toBe("Getting live data…");
    expect(legendFor("bart", { ...base, heard: "waiting" }).noLive).toBeUndefined();
    expect(legendFor("caltrain", { ...base, positions: TIMETABLE, heard: "waiting" }).how).toBe("Getting live data…");
    // A row that has come is the service's, whatever else is still on its way.
    expect(legendFor("bart", { ...base, status: row({ everySeconds: 30 }), heard: "waiting" }).how).toBe("BART’s stop times, about every 30 seconds");
  });
  // #240: 3 s without an answer, or a failure before the first view, is not an answer.
  it("while the stream hasn't answered, the last line says live data hasn't reached the page, and no key says there is none", () => {
    expect(legendFor("bart", { ...base, heard: "unheard" }).how).toBe("Live data hasn’t reached the page yet");
    expect(legendFor("bart", { ...base, heard: "unheard" }).noLive).toBeUndefined();
    // Caltrain's says what its positions note says, which words the same state (lib/positions.ts).
    expect(legendFor("caltrain", { ...base, positions: TIMETABLE, heard: "unheard" }).how).toBe(TIMETABLE);
    // A view the page set aside for its age (#234): there was live data, and it is old.
    expect(legendFor("bart", { ...base, heard: "old" }).how).toBe("Live data is more than 10 minutes old");
    expect(legendFor("bart", { ...base, heard: "old" }).noLive).toBeUndefined();
    // Once the stream has answered without a row: none.
    expect(legendFor("bart", { ...base, heard: "answered" }).how).toBe("No live data right now");
    expect(legendFor("bart", { ...base, heard: "answered" }).noLive).toBe("No live data right now: its lines and stations show, and no trains.");
  });
  it("says when an on system has no live data, and never for Caltrain or a system that is off", () => {
    const silent = row({ system: "muni", feed: "511", positions: "none", asOf: null, stale: true, vehicles: 0 });
    expect(legendFor("muni", { ...base, status: silent }).noLive).toBe("No live data right now: its lines and stations show, and no trains.");
    expect(legendFor("muni", { ...base, status: silent, on: false }).noLive).toBeUndefined();
    expect(legendFor("muni", { ...base, status: row({ system: "muni", feed: "511", positions: "reported", vehicles: 29 }) }).noLive).toBeUndefined();
    expect(legendFor("caltrain", base).noLive).toBeUndefined();
  });
});
