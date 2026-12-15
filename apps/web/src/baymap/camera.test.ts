import { describe, expect, it } from "vitest";
import { mapStations } from "../map/server";
import { mercX, mercY } from "../map/geo";
import type { LngLat } from "../map/model";
import { SYSTEM_DEFAULT_ON, SYSTEMS, type SystemId } from "@caltrip/data/network";
import { areaFraming, band, BAND, bayFraming, bayPoints, constrain, parsePath, RING, shortcutAt, shortcutPath, snapTarget, startBearing, ZOOM, zoomGoal, type Camera, type Viewport } from "./camera";
import { ringExtents } from "./server";

const STATIONS = mapStations();
const EXTENTS = ringExtents();
const only = (...ids: SystemId[]) => Object.fromEntries(SYSTEMS.map((id) => [id, ids.includes(id)])) as Record<SystemId, boolean>;
/** Every switch setting a rider can have: each system alone, the defaults, all, and none. */
const SETTINGS = [...SYSTEMS.map((id) => only(id)), { ...SYSTEM_DEFAULT_ON }, only(...SYSTEMS), only()];
const PLACES: Record<string, LngLat> = {
  gilroy: [-121.56659, 37.0045],
  antioch: [-121.78035, 37.99537],
  pittsburg: [-121.94424, 38.01891],
  richmond: [-122.35314, 37.93684],
  oakland: [-122.27205, 37.80295],
  hayward: [-122.08696, 37.6697],
};
/** BayMap.module.css: the header (72), the control column (68), the peeking sheet and the floating rows (92 + 96). */
const PHONE: Viewport = { width: 390, height: 844, padding: { top: 72, right: 68, bottom: 188, left: 16 } };
const DESK: Viewport = { width: 1440, height: 900, padding: { top: 92, right: 424, bottom: 108, left: 24 } };
const at = (id: string) => STATIONS.find((s) => s.id === id)!.at;
/** A point `m` metres north of `p`. */
const offset = (p: LngLat, m: number): LngLat => [p[0], p[1] + m / 111_195];

/** Where a point lands on screen under a camera, in CSS pixels (MapLibre's 512-pixel world). */
function project(c: Camera, v: Viewport, p: LngLat): { x: number; y: number } {
  const k = 512 * 2 ** c.zoom, r = (c.bearing * Math.PI) / 180;
  const dx = (mercX(p[0]) - mercX(c.center[0])) * k, dy = (mercY(p[1]) - mercY(c.center[1])) * k;
  // The camera's centre sits at the middle of the padded area; the world turns by −bearing on screen.
  const cx = v.padding.left + (v.width - v.padding.left - v.padding.right) / 2;
  const cy = v.padding.top + (v.height - v.padding.top - v.padding.bottom) / 2;
  return { x: cx + dx * Math.cos(r) + dy * Math.sin(r), y: cy - dx * Math.sin(r) + dy * Math.cos(r) };
}
const inside = (c: Camera, v: Viewport, p: LngLat) => {
  const q = project(c, v, p);
  return q.x >= v.padding.left - 0.5 && q.x <= v.width - v.padding.right + 0.5 && q.y >= v.padding.top - 0.5 && q.y <= v.height - v.padding.bottom + 0.5;
};
/** Anywhere on screen, under the header and sheet too (to half a pixel: a fitted point can sit on the very edge). */
const onScreen = (c: Camera, v: Viewport, p: LngLat) => {
  const q = project(c, v, p);
  return q.x >= -0.5 && q.x <= v.width + 0.5 && q.y >= -0.5 && q.y <= v.height + 0.5;
};

describe("bands", () => {
  it("splits at 10.6 and 12.5", () => {
    expect([8, 10.59, 10.6, 12.5, 12.51, 15].map(band)).toEqual(["far", "far", "middle", "middle", "near", "near"]);
    expect(BAND).toEqual({ middle: 10.6, near: 12.5 });
  });
});

describe("bounds", () => {
  it("holds the centre inside the Bay box and the zoom between 8 and 15", () => {
    expect(constrain({ lng: -124, lat: 39 }, 3)).toEqual({ center: [-123.1, 38.3], zoom: 8 });
    expect(constrain({ lng: -120, lat: 36 }, 18)).toEqual({ center: [-121.2, 36.9], zoom: 15 });
    expect(constrain({ lng: -122.2, lat: 37.5 }, 11)).toEqual({ center: [-122.2, 37.5], zoom: 11 });
  });
  it("every framing's centre is already inside it", () => {
    for (const v of [PHONE, DESK]) for (const on of SETTINGS) {
      const c = bayFraming(EXTENTS, on, v);
      expect(constrain({ lng: c.center[0], lat: c.center[1] }, c.zoom)).toEqual({ center: c.center, zoom: c.zoom });
    }
  });
});

describe("the ring of the Bay", () => {
  it("each system's extent lies inside the ring, and every system with lines has one", () => {
    const [[w, sth], [e, n]] = RING;
    for (const id of SYSTEMS) {
      expect(EXTENTS[id]?.length ?? 0, id).toBeGreaterThan(2);
      for (const [lon, lat] of EXTENTS[id]!) {
        expect(lon, id).toBeGreaterThanOrEqual(w - 1e-4), expect(lon, id).toBeLessThanOrEqual(e + 1e-4);
        expect(lat, id).toBeGreaterThanOrEqual(sth - 1e-4), expect(lat, id).toBeLessThanOrEqual(n + 1e-4);
      }
    }
  });
  it("Bay fits every point it frames, and none outside the ring: Gilroy, Antioch, Pittsburg and Richmond are not fitted", () => {
    const [[w, sth], [e, n]] = RING;
    const inRing = ([lon, lat]: LngLat) => lon >= w - 1e-4 && lon <= e + 1e-4 && lat >= sth - 1e-4 && lat <= n + 1e-4;
    for (const place of ["gilroy", "antioch", "pittsburg", "richmond"]) expect(inRing(PLACES[place]), place).toBe(false);
    for (const v of [PHONE, DESK]) for (const on of SETTINGS) {
      const c = bayFraming(EXTENTS, on, v);
      const where = `${v.width}px, ${SYSTEMS.filter((id) => on[id]).join("+") || "none"}`;
      for (const p of bayPoints(EXTENTS, on)) {
        expect(inRing(p), where).toBe(true);
        expect(inside(c, v, p), where).toBe(true);
      }
      // Gilroy, Antioch and Pittsburg fall outside the frame too, and on a desktop all four are off screen. On a phone
      // the turned frame is taller than the ring, so Richmond can show near its top with every system on.
      for (const place of ["gilroy", "antioch", "pittsburg"]) expect(inside(c, v, PLACES[place]), `${place}, ${where}`).toBe(false);
      if (v === DESK) for (const place of ["gilroy", "antioch", "pittsburg", "richmond"]) expect(onScreen(c, v, PLACES[place]), `${place}, ${where}`).toBe(false);
      expect(c.zoom).toBeGreaterThanOrEqual(8);
    }
  });
  it("Caltrain alone frames San Francisco to San Jose Diridon", () => {
    for (const v of [PHONE, DESK]) {
      const c = bayFraming(EXTENTS, only("caltrain"), v);
      expect(inside(c, v, at("san-francisco"))).toBe(true);
      expect(inside(c, v, at("san-jose-diridon"))).toBe(true);
    }
  });
  it("with BART on it takes in Oakland and Hayward, and San Francisco and Diridon still", () => {
    for (const v of [PHONE, DESK]) for (const on of [only("caltrain", "bart"), { ...SYSTEM_DEFAULT_ON }, only("bart")]) {
      const c = bayFraming(EXTENTS, on, v);
      expect(inside(c, v, PLACES.oakland)).toBe(true);
      expect(inside(c, v, PLACES.hayward)).toBe(true);
      if (on.caltrain) expect(inside(c, v, at("san-francisco"))).toBe(true), expect(inside(c, v, at("san-jose-diridon"))).toBe(true);
    }
  });
  it("VTA alone frames San Jose, closer in than the defaults; nothing on frames the whole ring", () => {
    for (const v of [PHONE, DESK]) {
      const vta = bayFraming(EXTENTS, only("vta"), v), all = bayFraming(EXTENTS, SYSTEM_DEFAULT_ON, v);
      expect(inside(vta, v, at("san-jose-diridon"))).toBe(true);
      expect(inside(vta, v, at("san-francisco"))).toBe(false);
      expect(vta.zoom).toBeGreaterThan(all.zoom);
      // Nothing on: the whole ring, meaning every system's lines in it.
      const none = bayFraming(EXTENTS, only(), v);
      for (const id of SYSTEMS) for (const p of EXTENTS[id]!) expect(inside(none, v, p), id).toBe(true);
    }
  });
  it("Bay frames the ring when nothing is on, even with no lines to fit", () => {
    for (const extents of [EXTENTS, {}]) for (const v of [PHONE, DESK]) {
      const c = bayFraming(extents, only(), v);
      expect(Number.isFinite(c.zoom)).toBe(true);
      expect(c.center[0]).toBeGreaterThan(RING[0][0]);
      expect(c.center[0]).toBeLessThan(RING[1][0]);
      expect(c.center[1]).toBeGreaterThan(RING[0][1]);
      expect(c.center[1]).toBeLessThan(RING[1][1]);
    }
  });
});

describe("framings", () => {
  it("a phone opens the Bay turned 30 degrees", () => {
    expect(startBearing({ width: 390, height: 844 })).toBe(-30);
    expect(startBearing({ width: 1440, height: 900 })).toBe(0);
  });
  it("the ring still fits a phone at that bearing", () => {
    const v = { width: 390, height: 844, padding: { top: 72, right: 0, bottom: 92, left: 0 } };
    const c = bayFraming(EXTENTS, SYSTEM_DEFAULT_ON, v);
    for (const p of bayPoints(EXTENTS, SYSTEM_DEFAULT_ON)) expect(onScreen(c, v, p)).toBe(true);
  });
  it("phones start turned, desktops north-up", () => {
    expect(startBearing(PHONE)).toBe(-30);
    expect(startBearing(DESK)).toBe(0);
    expect(bayFraming(EXTENTS, SYSTEM_DEFAULT_ON, PHONE).bearing).toBe(-30);
    expect(bayFraming(EXTENTS, SYSTEM_DEFAULT_ON, DESK).bearing).toBe(0);
    // A phone on its side is wide, not tall: north-up.
    expect(startBearing({ ...PHONE, width: 844, height: 390 })).toBe(0);
  });
  it("the defaults' Bay falls in the far band", () => {
    for (const v of [PHONE, DESK]) expect(band(bayFraming(EXTENTS, SYSTEM_DEFAULT_ON, v).zoom)).toBe("far");
  });
  it("Area holds about 1.5 km round the station, keeps the bearing, and is close enough to stay snapped", () => {
    for (const v of [PHONE, DESK]) {
      const c = areaFraming(STATIONS.find((s) => s.id === "millbrae")!, v, 25);
      expect(c.center).toEqual(at("millbrae"));
      expect(c.bearing).toBe(25);
      expect(c.zoom).toBeGreaterThan(BAND.near);
      expect(c.zoom).toBeLessThanOrEqual(ZOOM.max);
      expect(snapTarget(c, STATIONS)).toBe("millbrae");
    }
  });
  it("a shortcut is selected only at its framing, and Bay only at the framing for the systems on now", () => {
    const bay = bayFraming(EXTENTS, SYSTEM_DEFAULT_ON, DESK);
    expect(shortcutAt(bay, STATIONS, DESK, null, bay)).toBe("bay");
    expect(shortcutAt(bay, STATIONS, DESK, null, bayFraming(EXTENTS, only("vta"), DESK))).toBeNull();
    expect(shortcutAt({ ...bay, zoom: bay.zoom + 0.5 }, STATIONS, DESK, null, bay)).toBeNull();
    expect(shortcutAt({ ...bay, bearing: 20 }, STATIONS, DESK, null, bay)).toBeNull();
    expect(shortcutAt({ ...bay, center: [bay.center[0] + 0.2, bay.center[1]] }, STATIONS, DESK, null, bay)).toBeNull();
    const pa = STATIONS.find((s) => s.id === "palo-alto")!;
    const phoneBay = bayFraming(EXTENTS, SYSTEM_DEFAULT_ON, PHONE);
    expect(shortcutAt(areaFraming(pa, PHONE, 33), STATIONS, PHONE, "palo-alto", phoneBay)).toBe("area");
    expect(shortcutAt(areaFraming(pa, PHONE, 33), STATIONS, PHONE, null, phoneBay)).toBeNull();
  });
});

describe("snap", () => {
  const pa = at("palo-alto");
  it("needs zoom 12.5 and a station within 600 m", () => {
    expect(snapTarget({ center: pa, zoom: 12.5, bearing: 0 }, STATIONS)).toBe("palo-alto");
    expect(snapTarget({ center: pa, zoom: 12.4, bearing: 0 }, STATIONS)).toBeNull();
    expect(snapTarget({ center: offset(pa, 590), zoom: 13, bearing: 0 }, STATIONS)).toBe("palo-alto");
    expect(snapTarget({ center: offset(pa, 610), zoom: 13, bearing: 0 }, STATIONS)).toBeNull();
  });
  it("picks the nearer of two stations in range", () => {
    // No two Caltrain stations are within 1.2 km (Hayward Park and Hillsdale are the closest, 1.4 km), so two made up.
    const a = { ...STATIONS[0], id: "a", at: pa }, b = { ...STATIONS[1], id: "b", at: offset(pa, 500) };
    expect(snapTarget({ center: offset(pa, 300), zoom: 14, bearing: 0 }, [a, b])).toBe("b");
    expect(snapTarget({ center: offset(pa, 200), zoom: 14, bearing: 0 }, [a, b])).toBe("a");
  });
});

describe("paths", () => {
  it("round-trips", () => {
    expect(parsePath("/map/")).toEqual({ shortcut: "bay" });
    expect(parsePath("/map")).toEqual({ shortcut: "bay" });
    expect(parsePath("/map/palo-alto/platforms/")).toEqual({ shortcut: "station", station: "palo-alto" });
    expect(parsePath("/map/millbrae/")).toEqual({ shortcut: "area", station: "millbrae" });
    expect(shortcutPath("area", "millbrae")).toBe("/map/millbrae/");
    expect(shortcutPath("station", "millbrae")).toBe("/map/millbrae/platforms/");
    expect(shortcutPath("bay")).toBe("/map/");
    expect(parsePath(shortcutPath("bay"))).toEqual({ shortcut: "bay" });
    expect(shortcutPath("lines")).toBe("/map/lines/");
    expect(shortcutPath("lines", "millbrae")).toBe("/map/lines/");
    expect(parsePath("/map/lines/")).toEqual({ shortcut: "lines" });
    expect(parsePath("/map/lines")).toEqual({ shortcut: "lines" });
  });
  it("Lines has an address of its own: no station's id is `lines`, so /map/lines/ never names an Area", () => {
    expect(STATIONS.length).toBeGreaterThan(0);
    expect(STATIONS.map((s) => s.id)).not.toContain("lines");
  });
  it("the retired Line view's address, /map/#line, is Bay", () => {
    expect(parsePath(new URL("https://x/map/#line").pathname)).toEqual({ shortcut: "bay" });
  });
});

describe("where a zoom button's ease ends", () => {
  it("is a step from the drawn zoom when no ease is running", () => {
    expect(zoomGoal(11, null, 1)).toBe(12);
    expect(zoomGoal(11.3, null, -1)).toBeCloseTo(10.3, 10);
  });
  it("is a step from where the running ease is heading, however little of it is drawn", () => {
    // 11 → 12 is under way and has drawn up to 11.3: the second tap means 13, not 12.3 (#229).
    expect(zoomGoal(11.3, 12, 1)).toBe(13);
    expect(zoomGoal(11.3, 12, -1)).toBe(11);
  });
  it("two taps from just under the snap's reach end at the snap's reach or beyond, whatever frame was drawn between", () => {
    for (const drawn of [11, 11.05, 11.3, 11.6, 11.99]) expect(zoomGoal(drawn, zoomGoal(11, null, 1), 1)).toBeGreaterThanOrEqual(12.5);
  });
  it("stays inside the map's zoom range", () => {
    expect(zoomGoal(ZOOM.max, null, 1)).toBe(ZOOM.max);
    expect(zoomGoal(14.6, ZOOM.max, 1)).toBe(ZOOM.max);
    expect(zoomGoal(ZOOM.min, null, -1)).toBe(ZOOM.min);
    expect(zoomGoal(8.4, ZOOM.min, -1)).toBe(ZOOM.min);
  });
});
