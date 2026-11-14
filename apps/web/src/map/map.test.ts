import { describe, expect, it } from "vitest";
import { placeChips, screenDirection, segmentHitsBox, sidesOf, labelAnchor, type ChipRequest, type Pt } from "./collision";
import { cardsFor, gtfsConnections } from "./connections";
import { createCorridor } from "./corridor";
import { distance, mercX, mercY, metersPerPixel, pointAt } from "./geo";
import type { MapVehicle } from "./model";
import { fixtureConnections, mapStations } from "./server";
import * as fx from "@caltrip/data/fixtures";
import { cubicBezier } from "@caltrip/ui";
import { areaCamera, isPortrait, lineCamera, parseTierPath, PORTRAIT_BEARING, scaleBar, tierPath } from "./tiers";
import { VehicleAnimator } from "./vehicles";
import { panMs, snapMs } from "./motion";

const corridor = createCorridor(mapStations());
const coords = corridor.line.coords;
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

/** Projects lon/lat to screen pixels for a camera, the way MapLibre does (512-px world, padding shifts the centre). */
function screen([lon, lat]: [number, number], cam: { center: [number, number]; zoom: number; bearing: number }, w: number, h: number, pad: { top: number; right: number; bottom: number; left: number }) {
  const scale = 512 * 2 ** cam.zoom;
  const dx = (mercX(lon) - mercX(cam.center[0])) * scale, dy = (mercY(lat) - mercY(cam.center[1])) * scale;
  const r = (cam.bearing * Math.PI) / 180;
  const cx = pad.left + (w - pad.left - pad.right) / 2, cy = pad.top + (h - pad.top - pad.bottom) / 2;
  return { x: cx + dx * Math.cos(r) + dy * Math.sin(r), y: cy - dx * Math.sin(r) + dy * Math.cos(r) };
}

describe("tiers", () => {
  const phone = { w: 390, h: 844, pad: { top: 92, right: 16, bottom: 364, left: 16 } };
  const desk = { w: 1440, h: 900, pad: { top: 104, right: 428, bottom: 64, left: 24 } };

  it("turns the Line tier 40° on an upright phone and keeps it north-up elsewhere", () => {
    expect(isPortrait(phone.w, phone.h)).toBe(true);
    expect(isPortrait(844, 390)).toBe(false); // phone on its side
    expect(isPortrait(desk.w, desk.h)).toBe(false);
    expect(isPortrait(1024, 1366)).toBe(false); // tablet upright: wide layout, side panel
  });

  for (const [name, v, bearing] of [["phone", phone, PORTRAIT_BEARING], ["desktop", desk, 0]] as const) {
    it(`fits the whole line inside the padded ${name} viewport, touching two sides`, () => {
      const cam = lineCamera(coords, v.w, v.h, v.pad, bearing);
      const pts = coords.map((c) => screen(c, cam, v.w, v.h, v.pad));
      const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
      expect(Math.min(...xs)).toBeGreaterThanOrEqual(v.pad.left - 0.5);
      expect(Math.max(...xs)).toBeLessThanOrEqual(v.w - v.pad.right + 0.5);
      expect(Math.min(...ys)).toBeGreaterThanOrEqual(v.pad.top - 0.5);
      expect(Math.max(...ys)).toBeLessThanOrEqual(v.h - v.pad.bottom + 0.5);
      const fillsWidth = Math.max(...xs) - Math.min(...xs) > v.w - v.pad.left - v.pad.right - 1;
      const fillsHeight = Math.max(...ys) - Math.min(...ys) > v.h - v.pad.top - v.pad.bottom - 1;
      expect(fillsWidth || fillsHeight).toBe(true);
    });
  }

  it("stands the corridor upright on the phone: San Francisco above Gilroy", () => {
    const cam = lineCamera(coords, phone.w, phone.h, phone.pad, PORTRAIT_BEARING);
    const sf = screen(coords[0], cam, phone.w, phone.h, phone.pad), gilroy = screen(coords.at(-1)!, cam, phone.w, phone.h, phone.pad);
    expect(gilroy.y - sf.y).toBeGreaterThan(Math.abs(gilroy.x - sf.x) * 3);
  });

  it("shows 10 km at the Line tier and 500 m at the Area tier", () => {
    const area = areaCamera(corridor, "san-jose-diridon");
    expect(scaleBar("area", area)).toEqual({ meters: 500, pixels: Math.round(500 / metersPerPixel(area.center[1], area.zoom)) });
    expect(scaleBar("area", area)!.pixels).toBeGreaterThan(80);
    expect(scaleBar("line", lineCamera(coords, phone.w, phone.h, phone.pad, PORTRAIT_BEARING))!.meters).toBe(10_000);
    expect(scaleBar("station", area)).toBeNull();
  });

  it("names each tier with a URL and reads it back", () => {
    const isStation = (id: string) => Boolean(corridor.station(id));
    for (const [tier, id] of [["line", undefined], ["area", "palo-alto"], ["station", "palo-alto"]] as const) {
      expect(parseTierPath(tierPath(tier, id), isStation)).toEqual(id ? { tier, stationId: id } : { tier });
    }
    expect(parseTierPath("/map/nowhere", isStation)).toBeNull();
  });
});

describe("chip placement", () => {
  const vertical: [Pt, Pt][] = Array.from({ length: 20 }, (_, i) => [{ x: 200, y: i * 40 }, { x: 200, y: i * 40 + 40 }]);
  const scene = { segments: vertical, dots: [] as { x: number; y: number; r: number }[], bounds: { left: 0, top: 0, right: 400, bottom: 800 } };
  const along = { x: 0, y: 1 };
  const chip = (id: string, y: number): ChipRequest => ({ id, at: { x: 200, y }, along, side: sidesOf(along).chips, width: 34, height: 20 });

  it("never puts a chip on the line, and keeps chips apart", () => {
    const chips = ["a", "b", "c", "d", "e"].map((id, i) => chip(id, 300 + i * 6)); // five trains bunched together
    const out = placeChips(chips, { ...scene, dots: chips.map((c) => ({ ...c.at, r: 7 })) });
    const boxes = out.filter((p) => p.visible).map((p) => ({ left: p.x, top: p.y, right: p.x + 34, bottom: p.y + 20 }));
    expect(boxes.length).toBeGreaterThanOrEqual(4);
    for (const b of boxes) for (const [a, z] of vertical) expect(segmentHitsBox(a, z, b)).toBe(false);
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
      const [p, q] = [boxes[i], boxes[j]];
      expect(p.left < q.right && q.left < p.right && p.top < q.bottom && q.top < p.bottom).toBe(false);
    }
  });

  it("puts a lone chip right beside its train on the chip side, with no leader", () => {
    const [p] = placeChips([chip("a", 400)], scene);
    expect(p.visible).toBe(true);
    expect(p.leader).toBeNull();
    expect(p.x + 34).toBeLessThan(200); // chip side of a downward line is the left
  });

  it("gives a displaced chip a hairline leader back to its marker", () => {
    const out = placeChips([chip("a", 400), chip("b", 404)], scene);
    const displaced = out.find((p) => p.leader);
    expect(displaced).toBeDefined();
    expect(Math.hypot(displaced!.leader![0].x - 200, displaced!.leader![0].y - (displaced!.id === "a" ? 400 : 404))).toBeCloseTo(7, 0);
  });

  it("keeps last frame's spot while it still fits", () => {
    const first = placeChips([chip("a", 400), chip("b", 404)], scene);
    const slots = new Map(first.map((p) => [p.id, p.slot]));
    const second = placeChips([chip("a", 401), chip("b", 405)], scene, slots);
    expect(second.map((p) => p.slot)).toEqual(first.map((p) => p.slot));
  });

  it("puts station names on the other side of the line from chips", () => {
    const along = screenDirection(140, 0); // the corridor's heading, north-up
    const { names, chips } = sidesOf(along);
    expect(names.x * chips.x + names.y * chips.y).toBeCloseTo(-1);
    expect(labelAnchor(names).anchor).toBe("bottom-left"); // up and to the right of the station: the bay side
  });
});

describe("motion", () => {
  it("lengthens a pan with the pixels it covers", () => {
    expect(panMs(0)).toBe(180);
    expect(panMs(400)).toBe(400);
    expect(panMs(5000)).toBe(640);
  });

  it("lengthens a snap with the zoom distance it covers, in either direction", () => {
    expect(snapMs(9, 14)).toBe(640);
    expect(snapMs(14, 9)).toBe(640);
    expect(snapMs(14, 15.25)).toBe(320);
    expect(snapMs(14, 14)).toBe(220);
  });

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
