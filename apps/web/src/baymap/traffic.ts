// The traffic layer's file, as the live service serves it at /traffic: the motorways and major roads running
// slower than usual, in four steps, from TomTom. This module reads it, words it and turns it into the points the
// far-zoom glow is drawn from. The page never talks to TomTom: it knows TomTom only as a word in the note.
import type { Feature, FeatureCollection, Point } from "./network";

export const TRAFFIC_KEY = "caltrip.mapTraffic";
/** How often the file is asked for while the layer is on, whatever the answer. */
export const TRAFFIC_POLL_MS = 60_000;

export type TrafficStep = 1 | 2 | 3 | 4;
export const STEP_WORDS: Record<TrafficStep, string> = { 1: "Slower than usual", 2: "Much slower", 3: "Crawling", 4: "Closed" };

type LngLat = [number, number];
export type MultiLineString = { type: "MultiLineString"; coordinates: LngLat[][] };
export interface TrafficFile {
  asOf: string;
  source: "tomtom" | "replay";
  attribution: string;
  features: Feature<MultiLineString, { step: TrafficStep }>[];
}
export type TrafficState = { kind: "off" } | { kind: "loading" } | { kind: "on"; file: TrafficFile } | { kind: "unavailable" };

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isStep = (v: unknown): v is TrafficStep => v === 1 || v === 2 || v === 3 || v === 4;
const isLngLat = (v: unknown): v is LngLat => Array.isArray(v) && v.length >= 2 && Number.isFinite(v[0]) && Number.isFinite(v[1]);

/** The file, or null for anything that isn't one (a 503 body, HTML, a step outside 1 to 4, coordinates that aren't numbers). */
export function parseTraffic(json: unknown): TrafficFile | null {
  if (!isObj(json) || json.type !== "FeatureCollection" || !Array.isArray(json.features)) return null;
  const { asOf, source, attribution } = json;
  if (typeof asOf !== "string" || Number.isNaN(Date.parse(asOf))) return null;
  if (source !== "tomtom" && source !== "replay") return null;
  if (typeof attribution !== "string") return null;
  const features: TrafficFile["features"] = [];
  for (const f of json.features) {
    if (!isObj(f) || !isObj(f.properties) || !isObj(f.geometry)) return null;
    const step = f.properties.step;
    const g = f.geometry;
    if (!isStep(step) || g.type !== "MultiLineString" || !Array.isArray(g.coordinates)) return null;
    const lines = g.coordinates as unknown[];
    if (!lines.every((l) => Array.isArray(l) && l.every(isLngLat))) return null;
    features.push({ type: "Feature", properties: { step }, geometry: { type: "MultiLineString", coordinates: lines as LngLat[][] } });
  }
  return { asOf, source, attribution, features };
}

/** What the sheet says under the switch. */
export function trafficNote(s: TrafficState, now: number): string {
  switch (s.kind) {
    case "off":
      return "";
    case "loading":
      return "Loading traffic";
    case "unavailable":
      return "Traffic isn't available right now";
    case "on": {
      if (s.file.source === "replay") return "Illustrative traffic, from a recording";
      const min = Math.floor(Math.max(0, now - Date.parse(s.file.asOf)) / 60_000);
      return `Traffic from TomTom, ${min < 1 ? "just now" : `${min} min ago`}`;
    }
  }
}

const R = 6_371_000;
function metres(a: LngLat, b: LngLat): number {
  const rad = Math.PI / 180;
  const lat = ((a[1] + b[1]) / 2) * rad;
  return Math.hypot((b[0] - a[0]) * rad * Math.cos(lat), (b[1] - a[1]) * rad) * R;
}

/** A point every `everyM` metres along each line, weighted 0.25, 0.5, 0.75, 1 by step: what the far-zoom glow is drawn from. */
export function heatPoints(file: TrafficFile, everyM = 300): FeatureCollection<Point, { weight: number }> {
  const out: Feature<Point, { weight: number }>[] = [];
  for (const f of file.features) {
    const weight = f.properties.step / 4;
    for (const line of f.geometry.coordinates) {
      let next = 0; // distance along the line of the next point
      let at = 0;
      for (let i = 1; i < line.length; i++) {
        const a = line[i - 1];
        const b = line[i];
        const d = metres(a, b);
        // Half a metre of slack, so a line N × everyM long (give or take rounding) gets its end point.
        while (next <= at + d + 0.5) {
          const t = d === 0 ? 0 : Math.min(1, (next - at) / d);
          out.push({ type: "Feature", properties: { weight }, geometry: { type: "Point", coordinates: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t] } });
          next += everyM;
        }
        at += d;
      }
    }
  }
  return { type: "FeatureCollection", features: out };
}

/** Whether the rider left the layer on. False on any failure: off at first. */
export function loadOn(storage: Pick<Storage, "getItem"> | undefined): boolean {
  try {
    return storage?.getItem(TRAFFIC_KEY) === "on";
  } catch {
    return false;
  }
}

/** Keeps the choice on the device. Never throws: blocked storage still leaves the switch working for the visit. */
export function saveOn(storage: Pick<Storage, "setItem" | "removeItem"> | undefined, on: boolean): void {
  try {
    if (on) storage?.setItem(TRAFFIC_KEY, "on");
    else storage?.removeItem(TRAFFIC_KEY);
  } catch {
    // Storage blocked or full.
  }
}

/** What the poll needs of the page: whether it is hidden, and word when that changes. */
interface Doc {
  readonly hidden: boolean;
  addEventListener(type: "visibilitychange", f: () => void): void;
  removeEventListener(type: "visibilitychange", f: () => void): void;
}

export interface TrafficPoll {
  url: string;
  fetch: (url: string) => Promise<Response>;
  onState(s: TrafficState): void;
  /** The dev server draws a replay (illustrative); a built site treats one as unavailable, as it does replayed trains. */
  acceptReplay: boolean;
  doc?: Doc;
  every?: number;
}

/**
 * Asks for the file at once, then every TRAFFIC_POLL_MS whatever the answer (never sooner), while the page is
 * visible. Returns the stop. Anything but a good file (a 503, a 404 before the service has the route, a network
 * failure, junk) is `unavailable`; the switch stays usable and the rest of the map is untouched.
 */
export function startTrafficPoll(o: TrafficPoll): () => void {
  const every = o.every ?? TRAFFIC_POLL_MS;
  const doc = o.doc ?? document;
  let last = -Infinity;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;

  const ask = async () => {
    timer = undefined;
    if (stopped || doc.hidden) return;
    last = Date.now();
    schedule(every);
    let state: TrafficState = { kind: "unavailable" };
    try {
      const r = await o.fetch(o.url);
      if (r.ok) {
        const file = parseTraffic(await r.json().catch(() => null));
        if (file && (file.source !== "replay" || o.acceptReplay)) state = { kind: "on", file };
      }
    } catch {
      // Unreachable: unavailable.
    }
    if (!stopped) o.onState(state);
  };
  const schedule = (ms: number) => {
    if (timer !== undefined) clearTimeout(timer);
    timer = setTimeout(ask, ms);
  };
  const onVisibility = () => {
    if (doc.hidden) {
      if (timer !== undefined) clearTimeout(timer);
      timer = undefined;
    } else if (timer === undefined) {
      schedule(Math.max(0, last + every - Date.now()));
    }
  };
  doc.addEventListener("visibilitychange", onVisibility);
  schedule(0);
  return () => {
    stopped = true;
    if (timer !== undefined) clearTimeout(timer);
    doc.removeEventListener("visibilitychange", onVisibility);
  };
}
