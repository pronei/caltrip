import { describe, expect, it } from "vitest";
import { cardsFor, gtfsConnections } from "./connections";
import { createCorridor } from "./corridor";
import { distance, pointAt } from "./geo";
import type { MapVehicle } from "./model";
import { fixtureConnections, mapStations } from "./server";
import * as fx from "@caltrip/data/fixtures";
import { cubicBezier } from "@caltrip/ui";
import { VehicleAnimator } from "./vehicles";

const corridor = createCorridor(mapStations());
const line = corridor.line;

describe("corridor", () => {
  it("has the 30 stations with scheduled service, San Francisco to Gilroy, in order along the line", () => {
    expect(corridor.stations).toHaveLength(30);
    expect(corridor.stations[0].name).toBe("San Francisco");
    expect(corridor.stations.at(-1)!.name).toBe("Gilroy");
    for (let i = 1; i < corridor.stations.length; i++) expect(corridor.stations[i].measure).toBeGreaterThan(corridor.stations[i - 1].measure);
    expect(corridor.station("stanford")).toBeUndefined();
  });

  it("takes the eleven Express stops and the days served from @caltrip/data", () => {
    expect(corridor.stations.filter((s) => s.express).map((s) => s.name)).toEqual([
      "San Francisco", "22nd Street", "South San Francisco", "Millbrae", "San Mateo", "Hillsdale",
      "Redwood City", "Palo Alto", "Mountain View", "Sunnyvale", "San Jose Diridon",
    ]);
    expect(corridor.station("broadway")!.days).toBe("weekends");
    expect(corridor.station("gilroy")!.days).toBe("weekdays");
    expect(corridor.station("palo-alto")!.days).toBe("daily");
  });

  it("puts every station on the line at its measure", () => {
    for (const s of corridor.stations) expect(distance(pointAt(line, s.measure).at, s.at)).toBeLessThan(1);
  });
});

describe("connections", () => {
  it("finds Diridon's routes in the regional GTFS", () => {
    const names = gtfsConnections("san-jose-diridon").map((c) => c.name);
    expect(names).toEqual(expect.arrayContaining(["VTA Light Rail · Green Line", "ACE", "Capitol Corridor", "VTA buses"]));
  });

  it("uses the scenario's illustrative cards at Diridon and timetable-only cards elsewhere", () => {
    expect(cardsFor("san-jose-diridon", fx.connections).every((c) => c.provenance === "illustrative")).toBe(true);
    const pa = cardsFor("palo-alto", fx.connections);
    expect(pa.length).toBeGreaterThan(0);
    expect(pa.every((c) => c.provenance === "schedule" && c.directions.length === 0)).toBe(true);
  });

  it.skipIf(import.meta.env.PUBLIC_SCENARIO === "1")("has no illustrative cards without the scenario: routes only, no times", () => {
    expect(fixtureConnections).toEqual({});
    expect(cardsFor("san-jose-diridon", fixtureConnections).every((c) => c.provenance === "schedule" && c.directions.length === 0)).toBe(true);
  });
});

describe("trains between updates", () => {
  it("solves cubic-bezier like the browser", () => {
    const ease = cubicBezier(0.25, 0.1, 0.25, 1);
    expect(ease(0)).toBe(0);
    expect(ease(1)).toBe(1);
    expect(ease(0.5)).toBeCloseTo(0.8024, 3);
    // Glide's curve at parameter ½: x = 3·¼·½·0.3 + 3·½·¼·0.2 + ⅛ = 0.3125, y = 3·½·¼ + ⅛ = 0.5.
    const glide = cubicBezier(0.3, 0, 0.2, 1);
    expect(glide(0.3125)).toBeCloseTo(0.5, 4);
  });

  it("glides a train along the line from its drawn position to the new one", () => {
    const p = (fraction: number): MapVehicle => ({ train: 152, service: "local", direction: "sb", lat: 0, lon: 0, between: ["san-francisco", "22nd-street"], fraction, asOf: "", boarding: false, provenance: "schedule" });
    const linear = (t: number) => t;
    const anim = new VehicleAnimator(corridor, linear, 2000);
    anim.update([p(0.2)], 0);
    anim.update([p(0.6)], 1000);
    const measureAt = (now: number) => anim.frame(now).trains[0].measure;
    const [m0, m1] = [measureAt(1000), measureAt(3000)];
    expect(measureAt(2000)).toBeCloseTo((m0 + m1) / 2, 3);
    expect(anim.frame(2000).moving).toBe(true);
    expect(anim.frame(3000).moving).toBe(false);
    const drawn = anim.frame(2000).trains[0];
    expect(drawn.at).toEqual(pointAt(line, drawn.measure).at); // on the line, not cutting across
  });

  it("jumps with reduced motion", () => {
    const anim = new VehicleAnimator(corridor, (t) => t, 0);
    const p: MapVehicle = { train: 1, service: "local", direction: "nb", lat: 0, lon: 0, between: ["palo-alto", "menlo-park"], fraction: 0.5, asOf: "", boarding: false, provenance: "schedule" };
    anim.update([{ ...p, fraction: 0 }], 0);
    anim.update([p], 10);
    expect(anim.frame(10).moving).toBe(false);
  });
});
