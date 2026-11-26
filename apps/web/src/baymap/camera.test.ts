import { describe, expect, it } from "vitest";
import { mapStations } from "../map/server";
import { mercX, mercY } from "../map/geo";
import type { LngLat } from "../map/model";
import { areaFraming, band, BAND, constrain, framing, parsePath, shortcutAt, shortcutPath, snapTarget, startBearing, ZOOM, type Camera, type Viewport } from "./camera";

const STATIONS = mapStations();
const PHONE: Viewport = { width: 390, height: 844, padding: { top: 132, right: 16, bottom: 188, left: 16 } };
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
    for (const v of [PHONE, DESK]) for (const s of ["bay", "line"] as const) {
      const c = framing(s, STATIONS, v);
      expect(constrain({ lng: c.center[0], lat: c.center[1] }, c.zoom)).toEqual({ center: c.center, zoom: c.zoom });
    }
  });
});

describe("framings", () => {
  it("Bay holds San Francisco and Diridon but not Gilroy; Line holds Gilroy", () => {
    for (const v of [PHONE, DESK]) {
      const bay = framing("bay", STATIONS, v), line = framing("line", STATIONS, v);
      expect(inside(bay, v, at("san-francisco"))).toBe(true);
      expect(inside(bay, v, at("san-jose-diridon"))).toBe(true);
      expect(inside(bay, v, at("gilroy"))).toBe(false);
      expect(inside(line, v, at("san-francisco"))).toBe(true);
      expect(inside(line, v, at("gilroy"))).toBe(true);
    }
  });
  it("phones start turned 40 degrees, desktops north-up", () => {
    expect(startBearing(PHONE)).toBe(-40);
    expect(startBearing(DESK)).toBe(0);
    expect(framing("bay", STATIONS, PHONE).bearing).toBe(-40);
    expect(framing("bay", STATIONS, DESK).bearing).toBe(0);
    // A phone on its side is wide, not tall: north-up.
    expect(startBearing({ ...PHONE, width: 844, height: 390 })).toBe(0);
  });
  it("both fall in the far band and inside the zoom limits", () => {
    for (const v of [PHONE, DESK]) for (const s of ["bay", "line"] as const) {
      const z = framing(s, STATIONS, v).zoom;
      expect(band(z)).toBe("far");
      expect(z).toBeGreaterThanOrEqual(ZOOM.min);
    }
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
  it("a shortcut is selected only at its framing", () => {
    const c = framing("bay", STATIONS, DESK);
    expect(shortcutAt(c, STATIONS, DESK, null)).toBe("bay");
    expect(shortcutAt(framing("line", STATIONS, DESK), STATIONS, DESK, null)).toBe("line");
    expect(shortcutAt({ ...c, zoom: c.zoom + 0.5 }, STATIONS, DESK, null)).toBeNull();
    expect(shortcutAt({ ...c, bearing: 20 }, STATIONS, DESK, null)).toBeNull();
    expect(shortcutAt({ ...c, center: [c.center[0] + 0.2, c.center[1]] }, STATIONS, DESK, null)).toBeNull();
    const pa = STATIONS.find((s) => s.id === "palo-alto")!;
    expect(shortcutAt(areaFraming(pa, PHONE, 33), STATIONS, PHONE, "palo-alto")).toBe("area");
    expect(shortcutAt(areaFraming(pa, PHONE, 33), STATIONS, PHONE, null)).toBeNull();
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
    expect(parsePath("/map/", "#line")).toEqual({ shortcut: "line" });
    expect(parsePath("/map/", "")).toEqual({ shortcut: "bay" });
    expect(parsePath("/map", "")).toEqual({ shortcut: "bay" });
    expect(parsePath("/map/palo-alto/platforms/", "")).toEqual({ shortcut: "station", station: "palo-alto" });
    expect(parsePath("/map/millbrae/", "#line")).toEqual({ shortcut: "area", station: "millbrae" });
    expect(shortcutPath("area", "millbrae")).toBe("/map/millbrae/");
    expect(shortcutPath("station", "millbrae")).toBe("/map/millbrae/platforms/");
    expect(shortcutPath("bay")).toBe("/map/");
    expect(shortcutPath("line")).toBe("/map/#line");
    for (const s of ["bay", "line"] as const) expect(parsePath(...(shortcutPath(s).split(/(?=#)/) as [string, string]))).toEqual({ shortcut: s });
  });
});
