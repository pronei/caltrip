// Every system's trains as MapLibre layers (no DOM node per train): a tail, a halo, the dot and one ring on a new
// report, redrawn ten times a second from the page's clock (the picked train is the island's badge, over its dot).
// `frame` is the pure part: what to draw for a list of vehicles at a moment. `addTrainLayers` puts it on a map; it lives in the lazy chunk with
// the controller, which is its only caller.
import type { GeoJSONSource, Map as MapLibreMap, MapMouseEvent } from "maplibre-gl";
import type { NetworkVehicle, PositionSourceKind } from "@caltrip/data/live/browser";
import type { SystemId } from "@caltrip/data/network";
import { metersPerPixel } from "../map/geo";
import type { LngLat } from "../map/model";
import { measure, pointAt, slice, type Measured } from "./along";
import { alongAt, corrected, CORRECT_MS, haloAt, HALO_CAP_S, isFresh, speedAt, tailAt } from "./moving";
import { BAND, band } from "./camera";
import { LAYER, MARK, NEAR_SIDE_PX, SOLO_GAP_PX, VEHICLE_LAYER, VEHICLE_SOURCE, vehiclePaint, type Theme } from "./style";
import type { SystemsOn } from "./systems";

/** Bottom to top, all before LAYER.vehicleSlot. */
export const VEHICLE_LAYERS = [VEHICLE_LAYER.tails, VEHICLE_LAYER.halos, VEHICLE_LAYER.dots, VEHICLE_LAYER.rings] as const;
/** The marks are redrawn this often at most: while a ring goes out or a correction glides, or zoomed in close. */
export const FRAME_MS = 100;
/**
 * ...and this often at least. Each redraw repaints the whole map, which on a phone without a GPU (and in Lighthouse)
 * is a long task; zoomed out to the Bay a train takes seconds to cross a pixel, so a redraw in between shows nothing.
 */
export const MAX_FRAME_MS = 10_000;
/** Redraw when the fastest mark has moved this far on screen... */
export const STEP_PX = 1;
/** ...or this far in the far band, the whole Bay, where a mark is one dot of a hundred and holds a pixel for seconds. */
export const FAR_STEP_PX = 2;

/** How far (px) the fastest mark moves on screen before a redraw, at this zoom. */
export const stepPx = (zoom: number): number => (band(zoom) === "far" ? FAR_STEP_PX : STEP_PX);
/**
 * Each system's top speed in service (m/s), for pacing frames only: Caltrain and BART 79–80 mph, ACE and Capitol
 * Corridor 79 mph, VTA light rail and SacRT 55 mph, Muni Metro 50 mph, the ferries about 38 knots. A late train given seconds
 * to reach its next stop is drawn arriving on time, faster than this; it just doesn't set the pace for every mark.
 */
export const TOP_SPEED: Record<SystemId, number> = { caltrain: 36, bart: 36, rail: 36, vta: 25, muni: 23, ferry: 20, sacrt: 25 };
/** The ring goes out over this long, once. */
export const RING_MS = 1400;
/** Frames further apart than this (a sleeping laptop, a throttled tab) are a jump: no easing, no rings. Well over MAX_FRAME_MS, so a quiet Bay's frames aren't. */
export const GAP_MS = 2 * MAX_FRAME_MS;
/** Under reduced motion the halo still says the report's age, in steps this long rather than a steady widening. */
export const HALO_STEP_S = 30;
/** After the tab comes back, reports for this long (ms) are a reconnect's catch-up, not news: no rings, no easing. */
export const QUIET_MS = 5000;
/** A tap within this many px of a dot picks it: a 44 px target round a 12 px dot. */
export const HIT_PX = 22;
/** The tail fades from nothing at its far end to MARK.tailOpacity at the mark, in this many pieces. */
const TAIL_PIECES = 5;
const NO_LINES: ReadonlySet<string> = new Set();

export interface DrawnVehicle {
  id: string;
  system: SystemId;
  /** The line it runs on (the network file's id). */
  line: string;
  /** With one system on, its line's own colour; otherwise absent (the system's). */
  color?: string;
  at: LngLat;
  /** Degrees clockwise from north, the way it is travelling. */
  bearing: number;
  alongM: number;
  halo: number;
  source: PositionSourceKind;
  standing: boolean;
  picked: boolean;
}

interface Seen {
  asOf: string;
  line: string;
  /** Where it was drawn last frame. */
  drawnM: number;
  /** The correction now running: from where it was drawn, the target then, and when it began (page clock). */
  fromM: number;
  targetM: number;
  since: number;
  /** When its ring began; absent when there is none. */
  ring?: number;
  /** Reduced motion: the moment its place was last taken, held until the next report. */
  placedAt: number;
}

/** Per id: the last asOf seen, where it was last drawn, when its correction and its ring began. */
export interface FrameState {
  per: Map<string, Seen>;
  /** The page clock at the last frame; undefined before the first. */
  last?: number;
  /** Set by the layers when the tab comes back: the next frame places every mark at once. */
  jump: boolean;
  /** After coming back, frames before this (page clock) are jumps too: the stream reconnects with a new report for every train, and none of them is news. */
  quietUntil?: number;
}

export function newFrameState(): FrameState {
  return { per: new Map(), jump: false };
}

/**
 * With one system on, where its marks sit: each line's offset to the right of its direction (metres now, for the
 * dots, which are placed here; px for the tails, which the tails layer offsets itself) and each line's colour.
 */
export interface Parted {
  shiftM: Map<string, number>;
  colors: Map<string, string>;
  tailPx?: Map<string, number>;
}

/** `at` moved `metres` to the right of the direction `bearing` (degrees clockwise from north). */
export function offsetPoint(at: LngLat, bearing: number, metres: number): LngLat {
  if (!metres) return at;
  const r = ((bearing + 90) * Math.PI) / 180;
  const dLat = (metres * Math.cos(r)) / 111_195;
  const dLon = (metres * Math.sin(r)) / (111_195 * Math.cos((at[1] * Math.PI) / 180));
  return [at[0] + dLon, at[1] + dLat];
}

export interface Frame {
  drawn: DrawnVehicle[];
  tails: { id: string; system: SystemId; line: LngLat[]; off?: number; color?: string }[];
  rings: { id: string; at: LngLat; system: SystemId; t: number; color?: string }[];
  /** A ring is going out or a correction gliding: frames want to come ten a second. */
  animating: boolean;
  /** The fastest drawn mark's speed, m/s (0 under reduced motion: marks hold still). */
  fastest: number;
}

/** How long until the next frame: as soon as the fastest mark moves STEP_PX on screen, between FRAME_MS and MAX_FRAME_MS; FRAME_MS while anything animates. */
export function frameInterval(metersPerPx: number, fastest: number, animating: boolean, reduced: boolean, step = STEP_PX): number {
  if (animating && !reduced) return FRAME_MS;
  if (reduced || !(fastest > 0)) return MAX_FRAME_MS;
  return Math.min(MAX_FRAME_MS, Math.max(FRAME_MS, ((step * metersPerPx) / fastest) * 1000));
}

/**
 * One frame, as data: what to draw for these vehicles at `now`. Pure but for `state`. Vehicles on a line the page
 * doesn't have, of a system that is off, or on a line switched off on its own (`off`), are left out. A new report
 * that moves a mark less than `snapM` metres (under STEP_PX on screen) puts it there at once: a Glide nobody can see
 * would only cost frames.
 */
export function frame(vehicles: NetworkVehicle[], lines: Map<string, Measured>, on: SystemsOn, picked: string | null, now: number, state: FrameState, reduced: boolean, snapM = 0, parted?: Parted, off: ReadonlySet<string> = NO_LINES): Frame {
  const jump = state.jump || state.last === undefined || now - state.last > GAP_MS || now < state.last - GAP_MS || (state.quietUntil !== undefined && now < state.quietUntil);
  const out: Frame = { drawn: [], tails: [], rings: [], animating: false, fastest: 0 };
  const present = new Set<string>();
  for (const v of vehicles) {
    const m = lines.get(v.line);
    if (!m || !on[v.system] || off.has(v.line)) continue;
    present.add(v.id);
    let p = state.per.get(v.id);
    if (!p || p.line !== v.line || jump) {
      const at = alongAt(v, now);
      p = { asOf: v.asOf, line: v.line, drawnM: at, fromM: at, targetM: at, since: now - CORRECT_MS, placedAt: now };
      state.per.set(v.id, p);
    } else if (p.asOf !== v.asOf) {
      // A new report: the ring, once, if it is news; and a Glide from where the mark is to where it should be.
      if (!reduced && isFresh(v, p.asOf, now)) p.ring = now;
      p.asOf = v.asOf;
      p.targetM = alongAt(v, now);
      p.fromM = Math.abs(p.targetM - p.drawnM) < snapM ? p.targetM : p.drawnM;
      p.since = now;
      p.placedAt = now;
    }
    // Under reduced motion a mark holds the place it was given until the next report; otherwise it runs on.
    const when = reduced ? p.placedAt : now;
    const target = alongAt(v, when);
    const drawnM = reduced ? target : corrected(p.fromM + (target - p.targetM), target, now - p.since, false);
    if (!reduced) {
      if (now - p.since < CORRECT_MS && Math.abs(drawnM - target) > 0.01) out.animating = true;
      out.fastest = Math.max(out.fastest, Math.min(speedAt(v, now), TOP_SPEED[v.system] ?? Infinity));
    }
    p.drawnM = drawnM;
    const point = pointAt(m, drawnM);
    const color = parted?.colors.get(v.line);
    point.at = offsetPoint(point.at, point.bearing, parted?.shiftM.get(v.line) ?? 0);
    const backward = v.next ? v.next.alongM < v.alongM : Boolean(v.reverse);
    const age = haloAt(v, now);
    const halo = reduced && v.source === "reported" ? Math.min(1, Math.floor((age * HALO_CAP_S) / HALO_STEP_S) * (HALO_STEP_S / HALO_CAP_S)) : age;
    out.drawn.push({
      id: v.id,
      system: v.system,
      line: v.line,
      ...(color && { color }),
      at: point.at,
      bearing: backward ? (point.bearing + 180) % 360 : point.bearing,
      alongM: drawnM,
      halo,
      source: v.source,
      standing: Boolean(v.standing) || speedAt(v, when) === 0,
      picked: v.id === picked,
    });
    const tail = tailAt(v, when);
    if (tail) {
      const shift = drawnM - target;
      const off = parted?.tailPx?.get(v.line);
      out.tails.push({ id: v.id, system: v.system, line: slice(m, tail[0] + shift, drawnM), ...(off !== undefined && { off }), ...(color && { color }) });
    }
    if (p.ring !== undefined) {
      const t = (now - p.ring) / RING_MS;
      if (t >= 0 && t < 1 && !reduced) {
        out.rings.push({ id: v.id, at: point.at, system: v.system, t, ...(color && { color }) });
        out.animating = true;
      }
      else p.ring = undefined;
    }
  }
  for (const id of state.per.keys()) if (!present.has(id)) state.per.delete(id);
  state.last = now;
  state.jump = false;
  return out;
}

// ── On the map ──────────────────────────────────────────────────────────────────────────────────────────────────

type Geo = { type: "FeatureCollection"; features: { type: "Feature"; properties: Record<string, unknown>; geometry: { type: "Point"; coordinates: LngLat } | { type: "LineString"; coordinates: LngLat[] } }[] };

/** The marks and rings as one point collection, and each tail as pieces that fade toward its far end. */
export function features(f: Frame): { marks: Geo; tails: Geo } {
  const marks: Geo = { type: "FeatureCollection", features: [] };
  for (const d of f.drawn) marks.features.push({ type: "Feature", properties: { kind: "mark", id: d.id, system: d.system, source: d.source, halo: d.halo, ...(d.color && { color: d.color }) }, geometry: { type: "Point", coordinates: d.at } });
  for (const r of f.rings) marks.features.push({ type: "Feature", properties: { kind: "ring", id: r.id, system: r.system, t: r.t, ...(r.color && { color: r.color }) }, geometry: { type: "Point", coordinates: r.at } });
  const tails: Geo = { type: "FeatureCollection", features: [] };
  for (const t of f.tails) {
    const m = measure(t.line);
    if (!(m.lengthM > 0)) continue;
    for (let k = 0; k < TAIL_PIECES; k++) {
      const piece = slice(m, (m.lengthM * k) / TAIL_PIECES, (m.lengthM * (k + 1)) / TAIL_PIECES);
      tails.features.push({ type: "Feature", properties: { id: t.id, system: t.system, o: (MARK.tailOpacity * (k + 1)) / TAIL_PIECES, ...(t.off !== undefined && { off: t.off }), ...(t.color && { color: t.color }) }, geometry: { type: "LineString", coordinates: piece } });
    }
  }
  return { marks, tails };
}

/** The one system that is on: each of its lines' place side by side (`offset`, `side`, as lineFeatures gives them) and colour, and how far apart they are (0 to 1). */
export interface PartedLines {
  lines: Map<string, { offset: number; side: number; color: string }>;
  k: number;
}

/** Where `parted` puts each line's marks at this zoom: metres to the right for the dots, px for the tails, and colours. */
export function partedAt(parted: PartedLines, zoom: number, metersPerPx: number): Parted {
  const shiftM = new Map<string, number>(), tailPx = new Map<string, number>(), colors = new Map<string, string>();
  const near = zoom >= BAND.near;
  for (const [id, l] of parted.lines) {
    const px = (l.offset * SOLO_GAP_PX + (near ? l.side * NEAR_SIDE_PX : 0)) * parted.k;
    shiftM.set(id, px * metersPerPx);
    tailPx.set(id, px);
    colors.set(id, l.color);
  }
  return { shiftM, tailPx, colors };
}

export interface TrainLayers {
  /** `off`: lines switched off on their own (lineSwitch.ts › Drawn): their trains aren't drawn. */
  set(vehicles: NetworkVehicle[], on: SystemsOn, picked: string | null, off?: ReadonlySet<string>): void;
  /** One system on: its marks ride its lines, `k` of the way out from the centreline; null with several on. */
  setParted(p: PartedLines | null): void;
  setTheme(t: Theme): void;
  setReducedMotion(reduced: boolean): void;
  positions(): DrawnVehicle[];
  /** The train a press at a point on screen picks (`resolve`): the nearest other-system dot within HIT_PX, a Caltrain train, or null. */
  hit(p: { x: number; y: number }): string | null;
  remove(): void;
}

export interface TrainLayerOptions {
  lines: Map<string, Measured>;
  theme: Theme;
  reduced: boolean;
  /** The page's clock (ms): the service's, never the device's. */
  clock(): number;
  onPick(id: string): void;
  /** After every frame, so the controller can move Caltrain's chips and the picked train's badge onto their dots. */
  onFrame?(): void;
  /** The pointer (never a touch) came over a train's dot (its id) or off every dot, for the train's card. */
  onHover?(id: string | null): void;
  /**
   * Whose a press at `p` is, given the nearest dot in reach and its distance: the controller weighs it against
   * Caltrain's trains and stations (pickAt.ts), and may answer a Caltrain train. Default: the nearest dot's.
   */
  resolve?(p: { x: number; y: number }, near: { id: string; d: number } | null): string | null;
}

/** Adds the four layers and two sources, and starts the timer. Paused while the document is hidden. */
export function addTrainLayers(map: MapLibreMap, o: TrainLayerOptions): TrainLayers {
  const empty: Geo = { type: "FeatureCollection", features: [] };
  map.addSource(VEHICLE_SOURCE.marks, { type: "geojson", data: empty });
  map.addSource(VEHICLE_SOURCE.tails, { type: "geojson", data: empty });
  for (const layer of vehiclePaint(o.theme)) map.addLayer(layer, LAYER.vehicleSlot);

  const state = newFrameState();
  let vehicles: NetworkVehicle[] = [];
  let on: SystemsOn | null = null;
  let linesOff: ReadonlySet<string> = NO_LINES;
  let picked: string | null = null;
  let reduced = o.reduced;
  let drawn: DrawnVehicle[] = [];
  let raf = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let lastAt = -Infinity;
  let interval: number = FRAME_MS;
  let removed = false;
  let parted: PartedLines | null = null;
  let zoomRaf = 0;
  const hidden = () => typeof document !== "undefined" && document.visibilityState === "hidden";

  const draw = () => {
    if (!on) return;
    const zoom = map.getZoom(), step = stepPx(zoom);
    const mpp = metersPerPixel(map.getCenter().lat, zoom);
    const f = frame(vehicles, o.lines, on, picked, o.clock(), state, reduced, step * mpp, parted ? partedAt(parted, zoom, mpp) : undefined, linesOff);
    drawn = f.drawn;
    interval = frameInterval(mpp, f.fastest, f.animating, reduced, step);
    const { marks, tails } = features(f);
    (map.getSource(VEHICLE_SOURCE.marks) as GeoJSONSource | undefined)?.setData(marks as never);
    (map.getSource(VEHICLE_SOURCE.tails) as GeoJSONSource | undefined)?.setData(tails as never);
    o.onFrame?.();
  };

  const tick = (t: number) => {
    raf = 0;
    if (removed || hidden()) return;
    if (t - lastAt >= interval) {
      lastAt = t;
      draw();
    }
    if (!vehicles.length) return;
    // Wake for the next frame (frameInterval).
    timer = setTimeout(() => {
      timer = undefined;
      if (!removed && !hidden()) raf = requestAnimationFrame(tick);
    }, Math.max(0, interval - (performance.now() - lastAt)));
  };
  const start = () => {
    if (!raf && !timer && !removed && !hidden()) raf = requestAnimationFrame(tick);
  };

  const onVisible = () => {
    if (hidden()) {
      if (raf) cancelAnimationFrame(raf);
      clearTimeout(timer);
      raf = 0;
      timer = undefined;
      return;
    }
    // Back: every mark where it should be at once; nothing sweeps, no ring fires, nor for the catch-up that follows.
    state.jump = true;
    state.quietUntil = o.clock() + QUIET_MS;
    draw();
    lastAt = performance.now();
    start();
  };
  document.addEventListener("visibilitychange", onVisible);

  const onClick = (e: MapMouseEvent) => {
    const id = layers.hit(e.point);
    if (id) o.onPick(id);
  };
  // A touch's compatibility mouse events don't hover: the last pointer's kind is kept from the pointer events before them.
  let touch = false;
  const onPointer = (e: PointerEvent) => void (touch = e.pointerType === "touch");
  const container = map.getCanvasContainer();
  container.addEventListener("pointerdown", onPointer, { capture: true, passive: true });
  container.addEventListener("pointermove", onPointer, { capture: true, passive: true });
  let hovered: string | null = null;
  const hover = (id: string | null) => {
    if (id === hovered) return;
    hovered = id;
    o.onHover?.(id);
  };
  const onMove = (e: MapMouseEvent) => {
    const id = layers.hit(e.point);
    if (id) map.getCanvas().style.cursor = "pointer";
    // A Caltrain train's card is its own button's to show: the reach past its edge only takes the press.
    if (!touch) hover(id && drawn.some((d) => d.id === id && d.system !== "caltrain") ? id : null);
  };
  const onOut = () => hover(null);
  // Parted, a dot's offset is in pixels, so a zoom moves it in metres: redraw with the map, once a frame.
  const onZoom = () => {
    if (!parted || zoomRaf) return;
    zoomRaf = requestAnimationFrame(() => {
      zoomRaf = 0;
      if (!removed) draw();
    });
  };
  map.on("click", onClick);
  map.on("mousemove", onMove);
  map.on("mouseout", onOut);
  map.on("zoom", onZoom);

  const layers: TrainLayers = {
    set(v, systems, p, off = NO_LINES) {
      vehicles = v;
      on = systems;
      linesOff = off;
      picked = p;
      draw();
      lastAt = performance.now();
      // The next frame's time is from this draw: a wait still pending from before (seconds, on a quiet Bay) is dropped.
      clearTimeout(timer);
      timer = undefined;
      start();
    },
    setParted(p) {
      parted = p && p.lines.size ? p : null;
      draw();
    },
    setTheme(t) {
      for (const layer of vehiclePaint(t)) {
        if (!map.getLayer(layer.id)) continue;
        const paint = (layer.paint ?? {}) as Record<string, unknown>;
        for (const k of Object.keys(paint)) map.setPaintProperty(layer.id, k as never, paint[k] as never);
      }
    },
    setReducedMotion(r) {
      reduced = r;
      state.jump = true;
      draw();
    },
    positions: () => drawn,
    hit(p) {
      if (!map.getLayer(VEHICLE_LAYER.dots)) return null;
      const hits = map.queryRenderedFeatures([[p.x - HIT_PX, p.y - HIT_PX], [p.x + HIT_PX, p.y + HIT_PX]], { layers: [VEHICLE_LAYER.dots] });
      let best: string | null = null, bestD = Infinity;
      for (const f of hits) {
        const id = String(f.properties?.id ?? "");
        const d0 = drawn.find((d) => d.id === id);
        if (!d0) continue;
        const q = map.project(d0.at);
        const d = (q.x - p.x) ** 2 + (q.y - p.y) ** 2;
        if (d < bestD) (best = id), (bestD = d);
      }
      const near = best === null ? null : { id: best, d: Math.sqrt(bestD) };
      return o.resolve ? o.resolve(p, near) : best;
    },
    remove() {
      removed = true;
      if (raf) cancelAnimationFrame(raf);
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
      map.off("click", onClick);
      map.off("mousemove", onMove);
      map.off("mouseout", onOut);
      container.removeEventListener("pointerdown", onPointer, { capture: true });
      container.removeEventListener("pointermove", onPointer, { capture: true });
      map.off("zoom", onZoom);
      if (zoomRaf) cancelAnimationFrame(zoomRaf);
      for (const id of [...VEHICLE_LAYERS].reverse()) if (map.getLayer(id)) map.removeLayer(id);
      for (const id of Object.values(VEHICLE_SOURCE)) if (map.getSource(id)) map.removeSource(id);
    },
  };
  return layers;
}

/** The page's lines measured once, by id, for `frame`. */
export function measureLines(lines: { id: string; shape: LngLat[] }[]): Map<string, Measured> {
  return new Map(lines.map((l) => [l.id, measure(l.shape)]));
}
