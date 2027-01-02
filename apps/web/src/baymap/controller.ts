// MapLibre for the new map: a free camera (drag, pinch or wheel, turn with two fingers or ctrl-drag; never tilt),
// the network's lines and stops, Caltrain's stations as connection marks, the snap to a station, and Caltrain's
// trains and the picked train's badge placed every frame. The only file that imports maplibre-gl; the island loads
// it with import(), after hydration, with PMTiles, MapLibre's worker and its CSS.
import type { GeoJSONSource, Map as MapLibreMap, MapLibreEvent } from "maplibre-gl";
import type { NetworkVehicle } from "@caltrip/data/live/browser";
import type { StationRank, SystemId } from "@caltrip/data/network";
import { brake, brakeZoom, connectionMarkSvg, curveFn, DUR, type SystemKey } from "@caltrip/ui";
import type { Corridor } from "../map/corridor";
import { mercX, mercY, metersPerPixel } from "../map/geo";
import type { LngLat, MapStation, MapVehicle } from "../map/model";
import { VehicleAnimator } from "../map/vehicles";
import type { Measured } from "./along";
import { chipBox, chooseSides, homeSide, type Box, type ChipAsk, type ChipSide } from "./chips";
import { areaFraming, band, BAND, constrain, snapTarget, ZOOM, zoomGoal, type Band, type Camera, type Viewport } from "./camera";
import { showsAt, stageOf, stationFeatures } from "./labels";
import { lineFeatures, soloShows, stopFeatures } from "./network";
import { trainAt, type CaltrainSpot } from "./pickAt";
import type { PageNetwork } from "./server";
import { buildStyle, LAYER, lineOffsetAt, palette, SOLO_GAP_PX, STOP_ICON, stopIconSvg, type Theme } from "./style";
import { drawnLineFeatures, drawnStopFeatures, namePlace, soloDotFeatures, soloStops, withoutLines, type SoloStop } from "./soloStops";
import { solo, type SystemsOn } from "./systems";
import { addTrainLayers, measureLines, type DrawnVehicle, type PartedLines, type TrainLayers } from "./trainLayers";
import { CardIntent, placeCard, type Point, type Rect, type Side } from "./TrainCard.place";

export interface BayMapOptions {
  container: HTMLElement;
  /** Holds one element per Caltrain train with `data-train`; the controller places each over its train. */
  trains: HTMLElement;
  /**
   * One element the controller keeps over the picked train; hidden when nothing is picked or the train isn't drawn.
   * Once placed for a pick it stays where the train was last drawn, so the badge in it can Depart there.
   */
  badge: HTMLElement;
  /** Absolute URL of the Bay's .pmtiles archive. */
  tiles: string;
  /** Read the archive in one request instead of by ranges: the dev fixture, on hosts without byte serving (#57). */
  tilesWhole: boolean;
  /** Absolute glyph URL template. */
  glyphs: string;
  theme: Theme;
  reducedMotion: boolean;
  start: Camera;
  /** A station the map opens snapped to (/map/<station>/). */
  snapped?: string | null;
  viewport: Viewport;
  network: PageNetwork;
  corridor: Corridor;
  stations: MapStation[];
  interchanges: Record<string, SystemId[]>;
  systems: SystemsOn;
  /** On every moveend; `byUser` when a gesture, a key, a zoom button or locate moved it. */
  onCamera(c: Camera, byUser: boolean): void;
  /** The zoom crossed into another band (during a gesture too). */
  onBand?(b: Band): void;
  /** A station to settle on, or released. */
  onSnap(station: string | null): void;
  onPickStation(id: string): void;
  /** The basemap failed after the map was up: the lines, stations and trains still show. */
  onError(e: Error): void;
  /** The page's clock (ms), the service's: every system's trains are placed by it. Default the device's. */
  clock?(): number;
  /** A train of any system tapped on the map (Caltrain's chips are the island's own buttons). */
  onPickVehicle?(id: string): void;
  /**
   * The train's card (#205): one element the controller keeps beside the train the card is for, clear of what `avoid`
   * selects (in the map's shell: the header, the controls, the shortcuts) and of the visible map's edges. The pointer
   * resting on a train's dot or chip shows it (CardIntent); `showCard` does at once, for keyboard focus.
   */
  card?: HTMLElement;
  avoid?: string;
  /** The train the card is for now, or null: the island draws the card in `card`. */
  onCard?(id: string | null): void;
}

export interface BayMapController {
  /** M4 and M6 add their layers through this. */
  readonly map: MapLibreMap;
  /**
   * Glide to a camera, its length from the distance (brake); at once under reduced motion. With `viewport`, the camera
   * is for that new viewport and its padding Glides there in the same move (the pane put away or brought back at Bay).
   */
  go(c: Camera, o?: { instant?: boolean; viewport?: Viewport }): void;
  /** Settle on a station: its Area framing at the current bearing, and the snap. */
  showStation(id: string): void;
  zoomBy(steps: 1 | -1): void;
  resetBearing(to: number): void;
  centerOn(at: LngLat, zoom?: number): void;
  /** Brings a place to the middle of the visible map, zooming in to `zoom` if further out; never snaps. */
  showPlace(at: LngLat, zoom: number): void;
  camera(): Camera;
  /** At least one Caltrain station is inside the visible map: the viewport less its padding (the header, the sheet or pane). */
  stationOnScreen(): boolean;
  /** Some of a system's lines is inside the visible map. */
  systemOnScreen(id: SystemId): boolean;
  setViewport(v: Viewport): void;
  /** A new viewport whose padding changed: the place at the middle of the visible map stays there, with a Glide. */
  repad(v: Viewport): void;
  setTheme(t: Theme): void;
  setReducedMotion(reduced: boolean): void;
  /**
   * The systems on and (WP32) the lines of them switched off one by one: a line off loses its stroke, its name, its
   * trains, its dots on a solo system's stations and any station only it serves, at once. Framing still fits systems.
   */
  setSystems(on: SystemsOn, off?: ReadonlySet<string>): void;
  /** Caltrain's trains: each glides to its new place; the island draws them (and marks the picked one). The fallback when the service has no network view. */
  setTrains(trains: MapVehicle[]): void;
  /** Every system's trains from the network view, moving between reports; Caltrain's chips ride their dots. */
  setVehicles(vehicles: NetworkVehicle[], picked: string | null): void;
  /** Where each train was drawn on the last frame (the e2e tests read this). */
  vehiclePositions(): DrawnVehicle[];
  /** The picked train, of any system (a Caltrain number or "<system>:<id>"): the badge goes over it from now. */
  setPicked(id: string | null): void;
  /** Places the chips and the badge now, from the last frame: the island calls it when it has drawn them anew. */
  redraw(): void;
  /** The dashed bus corridors for one station, drawn in the near band; null clears them. */
  setCorridors(station: string | null): void;
  /** A train's card at once (its button has keyboard focus), or none (focus gone, Escape). */
  showCard(id: string | null): void;
  destroy(): void;
}

let protocol: import("pmtiles").Protocol | null = null;
const READY_TIMEOUT_MS = 30_000;
const GLIDE_MS = 2000;
const GLIDE_CURVE = curveFn("glide");
const ICON_PX = 28;
const ICON_RATIO = 2;
/** Another system's stop mark, at its largest (style.ts scales it down by zoom). */
const STOP_ICON_PX = 12;

/** Rejects when WebGL, MapLibre or the tiles can't be had: the island keeps its preview and says so. */
export async function createBayMap(o: BayMapOptions): Promise<BayMapController> {
  const [ml, { PMTiles, Protocol }, { WholeFileSource }, worker] = await Promise.all([
    import("maplibre-gl"),
    import("pmtiles"),
    import("../map/tiles"),
    // Start fetching the worker alongside MapLibre itself rather than after it (the HTTP cache serves it to the Worker).
    import("maplibre-gl/dist/maplibre-gl-worker.mjs?url").then((w) => {
      fetch(w.default).catch(() => {});
      return w;
    }),
    // As a URL, so the stylesheet loads with the map instead of blocking the page's first paint.
    import("maplibre-gl/dist/maplibre-gl.css?url").then((css) => stylesheet(css.default)),
  ]);
  ml.setWorkerUrl(worker.default);
  if (!protocol) {
    protocol = new Protocol();
    ml.addProtocol("pmtiles", protocol.tile);
  }
  if (o.tilesWhole) protocol.add(new PMTiles(new WholeFileSource(o.tiles)));
  const c = new Controller(ml, o);
  try {
    await c.ready;
  } catch (err) {
    c.destroy();
    throw err;
  }
  return c;
}

function stylesheet(href: string): Promise<void> {
  if (document.querySelector(`link[href="${href}"]`)) return Promise.resolve();
  const link = Object.assign(document.createElement("link"), { rel: "stylesheet", href });
  const loaded = new Promise<void>((done) => {
    link.onload = link.onerror = () => done();
  });
  document.head.append(link);
  return loaded;
}

/**
 * Where a point is on the map's screen, or null when it is more than 40px off it. The container's size is read here,
 * once: a frame takes this before it writes any mark's place, so the browser never lays out between the writes.
 */
export function screenOf(container: HTMLElement, project: (p: LngLat) => { x: number; y: number }): (p: LngLat) => { x: number; y: number } | null {
  const { clientWidth: w, clientHeight: h } = container;
  return (p) => {
    const q = project(p);
    return q.x > -40 && q.x < w + 40 && q.y > -40 && q.y < h + 40 ? q : null;
  };
}

/** Each chip's width, measured once (its number doesn't change): 0 while it isn't laid out, as in dot mode. */
const chipWidths = new WeakMap<HTMLElement, number>();
function chipWidth(el: HTMLElement): number {
  let w = chipWidths.get(el);
  if (w === undefined) {
    w = (el.lastElementChild as HTMLElement | null)?.offsetWidth ?? 0;
    if (w) chipWidths.set(el, w);
  }
  return w;
}

/**
 * Each of Caltrain's chips (`data-train`) over its train, hidden when it isn't drawn or is off the map. With
 * `namesUnder` (how many station names a box on the screen covers) each chip also takes a spot beside its dot that
 * keeps clear of the names and of the other chips (chips.ts › chooseSides; the picked train's first), written as
 * `data-side`. Widths are read before any write.
 */
export function placeChips(trains: HTMLElement, at: Map<string, LngLat>, on: (p: LngLat) => { x: number; y: number } | null, namesUnder?: ((b: Box) => number) | null): void {
  const els = [...trains.querySelectorAll<HTMLElement>("[data-train]")];
  const qs = els.map((el) => {
    const p = at.get(el.dataset.train ?? "");
    return p ? on(p) : null;
  });
  const sides = new Map<HTMLElement, ChipSide>();
  if (namesUnder) {
    const asks: { el: HTMLElement; ask: ChipAsk }[] = [];
    els.forEach((el, i) => {
      const q = qs[i];
      const w = q && el.dataset.mode !== "dot" ? chipWidth(el) : 0;
      if (!q || !w) return;
      const picked = el.dataset.picked !== undefined;
      const ask: ChipAsk = { x: q.x, y: q.y, w, home: homeSide(el.dataset.direction), was: el.dataset.side as ChipSide | undefined, picked };
      if (picked) asks.unshift({ el, ask });
      else asks.push({ el, ask });
    });
    const chosen = chooseSides(asks.map((a) => a.ask), namesUnder);
    asks.forEach((a, i) => sides.set(a.el, chosen[i]));
  }
  els.forEach((el, i) => {
    const q = qs[i];
    el.style.visibility = q ? "" : "hidden";
    if (q) el.style.transform = `translate3d(${q.x.toFixed(1)}px, ${q.y.toFixed(1)}px, 0)`;
    const side = sides.get(el);
    if (side && el.dataset.side !== side) el.dataset.side = side;
  });
}

/**
 * Whether any of a line is inside a box on the screen (the visible map: the viewport less its padding): a point of it,
 * or a stretch passing through between two points outside (Liang–Barsky).
 */
export function lineInBox(shape: LngLat[], project: (p: LngLat) => { x: number; y: number }, box: { left: number; top: number; right: number; bottom: number }): boolean {
  const inside = (q: { x: number; y: number }) => q.x >= box.left && q.x <= box.right && q.y >= box.top && q.y <= box.bottom;
  let a: { x: number; y: number } | null = null;
  for (const p of shape) {
    const b = project(p);
    if (inside(b)) return true;
    if (a) {
      const dx = b.x - a.x, dy = b.y - a.y;
      let t0 = 0, t1 = 1, meets = true;
      for (const [d, q] of [[-dx, a.x - box.left], [dx, box.right - a.x], [-dy, a.y - box.top], [dy, box.bottom - a.y]]) {
        if (d === 0) {
          if (q < 0) meets = false;
          continue;
        }
        const r = q / d;
        if (d < 0) t0 = Math.max(t0, r);
        else t1 = Math.min(t1, r);
      }
      if (meets && t0 <= t1) return true;
    }
    a = b;
  }
  return false;
}

/**
 * The chips look for names under them at most this often while the map is still (each look asks the map for its
 * placed labels: a few milliseconds for a screenful of trains), and once more each time it goes idle.
 */
const JUDGE_MS = 1000;
/** After the map goes idle, the look waits this long: a burst of idles (each redraw of the trains) is one look. */
const IDLE_LOOK_MS = 250;
/** The station names' `text-padding` (style.ts), which MapLibre counts in the box a query meets. */
const NAME_PADDING = 3;
/** What a chip keeps off: every system's station names. */
const CHIPS_KEEP_OFF = [LAYER.stationNames, LAYER.systemStopNames];

class Controller implements BayMapController {
  readonly map: MapLibreMap;
  readonly ready: Promise<void>;
  private animator: VehicleAnimator;
  private viewport: Viewport;
  private theme: Theme;
  private reduced: boolean;
  private systems: SystemsOn;
  /** Lines switched off on their own (lineSwitch.ts › Drawn). */
  private linesOff: ReadonlySet<string> = new Set();
  private band: Band;
  private snapped: string | null;
  /** The next move is the rider's (a zoom button, locate), though no input event started it. */
  private intent = false;
  /** Where the zoom button's ease now running ends: the next tap steps from here, not from the frame last drawn (zoomGoal). */
  private zoomHeading: number | null = null;
  /**
   * Where the shortcut's Glide now running ends (go, showStation): a new padding mid-move (the pane put away or brought
   * back) re-aims it rather than cutting it short (repad). An Area's station, since its framing's zoom follows the
   * viewport. Cleared at moveend, so it is held only while that move runs.
   */
  private goHeading: { camera: Camera; station?: MapStation } | null = null;
  private byUser = false;
  private moving = false;
  /** Counts moves, so a snap judged at the end of one is dropped when another has already started. */
  private moves = 0;
  private raf = 0;
  private removed = false;
  private up = false;
  private corridorsFor: string | null = null;
  private trainLayers: TrainLayers | null = null;
  /** The network view's trains are drawn: Caltrain's chips follow the layers, not the animator. */
  private fromNetwork = false;
  private pendingVehicles: { vehicles: NetworkVehicle[]; picked: string | null } | null = null;
  /** The picked train, where Caltrain's trains were drawn on the last frame (by number), and the pick the badge was
   * last placed for. */
  private picked: string | null = null;
  private caltrainAt = new Map<string, LngLat>();
  /** When the chips last took their spots beside their dots (clear of the names): at most every JUDGE_MS, and again once the map is idle. */
  private judgedAt = -Infinity;
  private judgeLater: ReturnType<typeof setTimeout> | undefined;
  private judgeDue = false;
  private badgeFor: string | null = null;
  /** Hides the host once the badge has had time to Depart from a train no longer drawn. */
  private badgeGone: ReturnType<typeof setTimeout> | undefined;
  /** The system whose lines are parted side by side (or parting, or closing back up), and how far apart (0 to 1). */
  private soloOf: SystemId | null = null;
  private partK = 0;
  private partRaf = 0;
  private partLines = new Map<SystemId, PartedLines["lines"]>();
  /** How many of the show-from thresholds (labels.ts) the zoom has passed: the stations are pushed again when it changes. */
  private stage: number;
  /** Half levels of zoom passed: a solo system's dots are sized, and its names placed, for each (pushStops). */
  private halfZoom: number;
  private measured: Map<string, Measured> | null = null;
  private soloMarks = new Map<SystemId, SoloStop[]>();
  private caltrainRank: Map<string, StationRank>;
  /** The train's card: which train, the side and place it was last given, and a Glide between two places. */
  private cardIntent = new CardIntent((id) => {
    this.cardFor = id;
    this.o.onCard?.(id);
    this.kick();
  });
  private cardFor: string | null = null;
  private cardSide: Side | undefined;
  private cardAt: Point | null = null;
  private cardGlide: { from: Point; start: number; ms: number } | null = null;
  private cardOff: (() => void) | null = null;

  constructor(
    ml: typeof import("maplibre-gl"),
    private o: BayMapOptions,
  ) {
    this.viewport = o.viewport;
    this.theme = o.theme;
    this.reduced = o.reducedMotion;
    this.systems = o.systems;
    this.snapped = o.snapped ?? null;
    this.band = band(o.start.zoom);
    this.stage = this.stageAt(o.start.zoom);
    this.halfZoom = Math.floor(o.start.zoom * 2);
    this.caltrainRank = new Map(o.network.stations.filter((s) => s.system === "caltrain").map((s) => [s.id, s.rank]));
    this.animator = new VehicleAnimator(o.corridor, curveFn("glide"), o.reducedMotion ? 0 : GLIDE_MS);
    // Throws without WebGL: createBayMap rejects and the island keeps its preview.
    this.map = new ml.Map({
      container: o.container,
      style: buildStyle({ theme: o.theme, tiles: `pmtiles://${o.tiles}`, glyphs: o.glyphs }),
      center: o.start.center,
      zoom: o.start.zoom,
      bearing: o.start.bearing,
      minZoom: ZOOM.min,
      maxZoom: ZOOM.max,
      // Rotation, never tilt.
      maxPitch: 0,
      pitchWithRotate: false,
      touchPitch: false,
      dragRotate: true,
      touchZoomRotate: true,
      keyboard: true,
      // The page draws its own attribution, always visible above the sheet.
      attributionControl: false,
      renderWorldCopies: false,
      // The centre is held inside the Bay box (camera.ts BOUNDS), not the whole viewport.
      transformConstrain: (lngLat, zoom) => {
        const c = constrain(lngLat, zoom);
        return { center: new ml.LngLat(c.center[0], c.center[1]), zoom: c.zoom };
      },
      // A symbol arriving (a station's mark or name as the zoom passes its rank's threshold) fades in: Roll.
      fadeDuration: o.reducedMotion ? 0 : DUR.roll,
    });
    this.map.setPadding(o.viewport.padding);
    this.map.jumpTo(o.start);
    const canvas = this.map.getCanvas();
    canvas.setAttribute("aria-label", "Map of Bay Area rail lines. Arrow keys move it, plus and minus zoom, shift with left and right turn it. Every train and station is also in the list after the map.");

    this.ready = new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("The map took too long to load")), READY_TIMEOUT_MS);
      this.map.on("error", (e) => {
        const { sourceId } = e as { sourceId?: string };
        const err = e.error instanceof Error ? e.error : new Error(String(e.error ?? "map error"));
        if (sourceId !== "basemap") return void console.warn("Map:", err.message);
        if (!this.up) {
          clearTimeout(timer);
          reject(err);
        } else this.o.onError(err);
      });
      this.map.once("load", async () => {
        try {
          await this.addIcons(this.theme);
          this.soloOf = solo(this.systems);
          this.partK = this.soloOf ? 1 : 0;
          this.measured = measureLines(o.network.lines);
          this.pushAll();
          this.trainLayers = addTrainLayers(this.map, {
            lines: this.measured,
            theme: this.theme,
            reduced: this.reduced,
            clock: o.clock ?? (() => Date.now()),
            onPick: (id) => o.onPickVehicle?.(id),
            onFrame: this.kick,
            onHover: (id) => this.cardIntent.hover(id),
            resolve: (p, near) => trainAt(p, this.caltrainSpots(p), near, this.stationUnder(p)),
          });
          this.applyPart();
          if (this.pendingVehicles) this.setVehicles(this.pendingVehicles.vehicles, this.pendingVehicles.picked);
          this.map.once("idle", () => {
            clearTimeout(timer);
            this.up = true;
            resolve();
            this.o.onCamera(this.camera(), false);
          });
        } catch (err) {
          clearTimeout(timer);
          reject(err as Error);
        }
      });
    });

    this.map.on("movestart", (e: MapLibreEvent<unknown>) => {
      this.moving = true;
      this.moves++;
      // The flag is taken here, not cleared at moveend: a zoom button pressed mid-move first ends the old move.
      if (e.originalEvent || this.intent) this.byUser = true;
      this.intent = false;
      this.kick();
    });
    this.map.on("move", this.kick);
    // The names are placed again after a move or a new set of stations: the chips look again once they have been.
    this.map.on("idle", () => {
      clearTimeout(this.judgeLater);
      this.judgeLater = setTimeout(() => {
        this.judgeDue = true;
        this.kick();
      }, IDLE_LOOK_MS);
    });
    this.map.on("zoom", () => {
      const z = this.map.getZoom();
      const stage = this.stageAt(z), half = Math.floor(z * 2);
      if (stage !== this.stage) {
        // A threshold passed: marks and names are added (in) or taken away (out) by rank, never both at once.
        this.stage = stage;
        this.pushStations();
        this.pushStops();
      } else if (half !== this.halfZoom && this.soloDrawn()) this.pushStops();
      this.halfZoom = half;
      const b = band(z);
      if (b === this.band) return;
      this.band = b;
      this.o.onBand?.(b);
    });
    this.map.on("moveend", this.onMoveEnd);
    this.map.on("click", (e) => {
      // A train's (trainLayers picks it), by pickAt.ts's order: what is painted under the press, then Caltrain.
      if (this.trainLayers?.hit(e.point)) return;
      const id = this.stationNear(e.point);
      if (id) this.o.onPickStation(id);
    });
    this.map.on("mousemove", (e) => {
      canvas.style.cursor = this.stationNear(e.point) ? "pointer" : "";
    });
    this.map.on("resize", this.kick);
    this.cardOff = this.listenForCard();
  }

  /**
   * The pointer over Caltrain's chips (the island's buttons over the map) and over the card itself, for CardIntent;
   * a touch never shows a card (a tap picks). Other systems' dots report through the train layers' onHover.
   */
  private listenForCard(): () => void {
    const { trains, card } = this.o;
    if (!card) return () => {};
    const chip = (e: Event) => (e.target as Element | null)?.closest?.<HTMLElement>("[data-train]")?.dataset.train ?? null;
    const over = (e: PointerEvent) => {
      const id = chip(e);
      if (id && e.pointerType !== "touch") this.cardIntent.hover(id);
    };
    const out = (e: PointerEvent) => {
      if (chip(e) && e.pointerType !== "touch" && !(e.relatedTarget as Element | null)?.closest?.("[data-train]")) this.cardIntent.hover(null);
    };
    const enter = (e: PointerEvent) => e.pointerType !== "touch" && this.cardIntent.card(true);
    const leave = (e: PointerEvent) => e.pointerType !== "touch" && this.cardIntent.card(false);
    trains.addEventListener("pointerover", over);
    trains.addEventListener("pointerout", out);
    card.addEventListener("pointerenter", enter);
    card.addEventListener("pointerleave", leave);
    return () => {
      trains.removeEventListener("pointerover", over);
      trains.removeEventListener("pointerout", out);
      card.removeEventListener("pointerenter", enter);
      card.removeEventListener("pointerleave", leave);
    };
  }

  showCard(id: string | null): void {
    this.cardIntent.focus(id);
  }

  // ── Camera ─────────────────────────────────────────────────────────────────────────────────────────────────────

  camera(): Camera {
    const c = this.map.getCenter();
    return { center: [c.lng, c.lat], zoom: this.map.getZoom(), bearing: this.map.getBearing() };
  }

  stationOnScreen(): boolean {
    const { width, height, padding: p } = this.viewport;
    return this.o.stations.some((st) => {
      const q = this.map.project(st.at);
      return q.x >= p.left && q.x <= width - p.right && q.y >= p.top && q.y <= height - p.bottom;
    });
  }

  systemOnScreen(id: SystemId): boolean {
    const { width, height, padding: p } = this.viewport;
    const box = { left: p.left, top: p.top, right: width - p.right, bottom: height - p.bottom };
    const project = (at: LngLat) => this.map.project(at);
    return this.o.network.lines.some((l) => l.system === id && lineInBox(l.shape, project, box));
  }

  private onMoveEnd = () => {
    this.zoomHeading = null;
    this.goHeading = null;
    const byUser = this.byUser;
    this.byUser = this.moving = false;
    this.kick();
    this.o.onCamera(this.camera(), byUser);
    if (!byUser) return;
    // Judged once the move has really ended: a move interrupted by another (a second zoom tap, a shortcut over a
    // pinch's inertia) ends here first, and the new one has started by the time this runs.
    const move = this.moves;
    queueMicrotask(() => {
      if (this.removed || this.moves !== move || this.map.isMoving()) return;
      // A move that ends close in on a Caltrain station settles on it; one that leaves the snap's range releases it.
      const target = snapTarget(this.camera(), this.o.stations);
      if (target && target !== this.snapped) this.showStation(target);
      else if (!target && this.snapped) {
        this.snapped = null;
        this.o.onSnap(null);
      }
    });
  };

  /** How long a move takes: the braking distance for its zoom levels or its on-screen travel, whichever is longer. */
  private durationTo(c: Camera): number {
    if (this.reduced) return 0;
    const from = this.camera();
    const k = 512 * 2 ** Math.min(from.zoom, c.zoom);
    const px = Math.hypot((mercX(c.center[0]) - mercX(from.center[0])) * k, (mercY(c.center[1]) - mercY(from.center[1])) * k);
    return Math.max(brakeZoom(c.zoom - from.zoom), brake(px));
  }

  /** How far the middle of the visible map travels on the screen when the padding becomes `v`'s: half the change each way. */
  private shiftTo(v: Viewport): number {
    const a = this.viewport.padding, b = v.padding;
    return Math.hypot((b.left - b.right - (a.left - a.right)) / 2, (b.top - b.bottom - (a.top - a.bottom)) / 2);
  }

  go(c: Camera, o: { instant?: boolean; viewport?: Viewport } = {}): void {
    this.glide(c, o);
  }

  /** go, for an Area too: `station` is the one it frames, kept with the heading so a new viewport can frame it again. */
  private glide(c: Camera, o: { instant?: boolean; viewport?: Viewport }, station?: MapStation): void {
    // Whatever a shortcut frames, the snap follows it: an Area framing is snapped, a Bay framing is not.
    this.snapped = snapTarget(c, this.o.stations);
    const v = o.viewport;
    // A new padding moves the picture too: Bay's ring fills the map's height either way, so its centre may not move at all.
    const duration = o.instant || this.reduced ? 0 : Math.max(this.durationTo(c), v ? brake(this.shiftTo(v)) : 0);
    if (v) this.viewport = v;
    this.map.easeTo({ center: c.center, zoom: c.zoom, bearing: c.bearing, ...(v && { padding: v.padding }), duration, easing: curveFn("glide"), essential: true });
    // After easeTo, as zoomHeading: starting it ends the move it replaces, and that moveend mustn't clear this heading.
    this.goHeading = this.map.isMoving() ? { camera: c, station } : null;
  }

  repad(v: Viewport): void {
    // A shortcut's Glide still running: re-aimed at its own end with the new padding, from where it is, so it lands
    // where the page says it is (an Area framed again for the new viewport). The snap stays the one it is heading for.
    const heading = this.map.isMoving() ? this.goHeading : null;
    if (heading) {
      const snapped = this.snapped;
      this.glide(heading.station ? areaFraming(heading.station, v, heading.camera.bearing) : heading.camera, { viewport: v }, heading.station);
      this.snapped = snapped;
      return;
    }
    // MapLibre keeps its centre at the middle of the padded box, so easing the padding alone keeps that place there.
    const duration = this.reduced ? 0 : brake(this.shiftTo(v));
    this.viewport = v;
    this.map.easeTo({ padding: v.padding, duration, easing: curveFn("glide"), essential: true });
  }

  showStation(id: string): void {
    const st = this.o.stations.find((s) => s.id === id);
    if (!st) return;
    this.glide(areaFraming(st, this.viewport, this.map.getBearing()), {}, st);
    this.snapped = id;
    this.o.onSnap(id);
  }

  zoomBy(steps: 1 | -1): void {
    this.intent = true;
    // Only while a zooming ease is running: any other move ends it first (moveend clears the heading), and with none
    // running, or one that never ran (reduced motion, or the end of the range), the drawn zoom is the place to start from.
    const zoom = zoomGoal(this.map.getZoom(), this.map.isZooming() ? this.zoomHeading : null, steps);
    this.map.easeTo({ zoom, duration: this.reduced ? 0 : brakeZoom(1), easing: curveFn("glide") });
    // After easeTo: starting it ends the ease it replaces, and that moveend must not clear this one's heading.
    this.zoomHeading = this.map.isZooming() ? zoom : null;
  }

  resetBearing(to: number): void {
    this.map.easeTo({ bearing: to, duration: this.reduced ? 0 : brakeZoom(1), easing: curveFn("glide") });
  }

  /**
   * Brings a place to the middle of the visible map, no further out than `zoom` (the pane's station lists). Not a
   * rider's own move of the map, so it never snaps to a Caltrain station that happens to be beside it.
   */
  showPlace(at: LngLat, zoom: number): void {
    const c = { center: at, zoom: Math.max(zoom, this.map.getZoom()), bearing: this.map.getBearing() };
    this.map.easeTo({ ...c, duration: this.durationTo(c), easing: curveFn("glide"), essential: true });
  }

  centerOn(at: LngLat, zoom = 13): void {
    this.intent = true;
    const c = { center: at, zoom, bearing: this.map.getBearing() };
    this.map.easeTo({ ...c, duration: this.durationTo(c), easing: curveFn("glide"), essential: true });
  }

  setViewport(v: Viewport): void {
    this.viewport = v;
    this.map.setPadding(v.padding);
  }

  setReducedMotion(reduced: boolean): void {
    this.reduced = reduced;
    // MapLibre has no setter for the symbols' fade (the Roll a mark or name arrives with); its field is read each frame.
    (this.map as unknown as { _fadeDuration: number })._fadeDuration = reduced ? 0 : DUR.roll;
    if (reduced && this.partRaf) this.glidePart(this.soloOf && solo(this.systems) ? 1 : 0);
    this.animator.setDuration(reduced ? 0 : GLIDE_MS);
    this.trainLayers?.setReducedMotion(reduced);
  }

  // ── Data ───────────────────────────────────────────────────────────────────────────────────────────────────────

  private source(id: string): GeoJSONSource | undefined {
    return this.map.getSource(id) as GeoJSONSource | undefined;
  }

  private pushAll(): void {
    this.pushNetwork();
    this.pushStations();
    this.source("caltrain")?.setData({ type: "FeatureCollection", features: this.systems.caltrain ? [{ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: this.o.corridor.line.coords } }] : [] });
    this.corridorsFor = null;
    const id = this.corridorsWanted;
    this.corridorsWanted = null;
    this.setCorridors(id);
  }

  private pushNetwork(): void {
    this.source("lines")?.setData(drawnLineFeatures(lineFeatures(this.o.network, this.systems, this.soloOf), this.linesOff));
    this.pushStops();
  }

  /** How many show-from thresholds `zoom` has passed, a system on alone having its own (labels.ts › soloRow). */
  private stageAt(zoom: number): number {
    return stageOf(zoom, soloShows(this.o.network, solo(this.systems)));
  }

  /** The one system on whose stations are drawn on their own lines: any but Caltrain, whose stations are its marks. */
  private soloDrawn(): SystemId | null {
    const only = solo(this.systems);
    return only && only !== "caltrain" && this.measured ? only : null;
  }

  /**
   * Other systems' stations shown at this zoom, by rank. With one system on alone, each is a dot on every line that
   * stops there (soloStops.ts): the dots ride their lines' offset, and each name hangs from the middle of its dots.
   * A dot is a piece of line a pixel long at the half level of zoom below this one, so this runs again each half level.
   */
  private pushStops(): void {
    const zoom = this.map.getZoom(), only = this.soloDrawn();
    const none = { type: "FeatureCollection" as const, features: [] };
    if (!only || !this.measured) {
      this.source("stops")?.setData(drawnStopFeatures(stopFeatures(this.o.network, this.systems, zoom), this.o.network, this.linesOff));
      this.source("solo-stops")?.setData(none);
      return;
    }
    let all = this.soloMarks.get(only);
    if (!all) {
      const places = this.partedLines(only);
      all = soloStops(this.o.network, only, this.measured, (line) => places.get(line));
      this.soloMarks.set(only, all);
    }
    // A line switched off takes its dots with it; a station left with none has no mark.
    const marks = withoutLines(all, this.linesOff);
    const lat = this.map.getCenter().lat, row = soloShows(this.o.network, only);
    const mpp = metersPerPixel(lat, zoom), near = zoom >= BAND.near;
    const byId = new Map(marks.map((m) => [m.id, m]));
    this.source("stops")?.setData(drawnStopFeatures(stopFeatures(this.o.network, this.systems, zoom, (id) => {
      const m = byId.get(id);
      return m && namePlace(m, near, mpp);
    }), this.o.network, this.linesOff));
    this.source("solo-stops")?.setData(soloDotFeatures(marks, (rank) => showsAt("mark", only, rank, zoom, only, row), metersPerPixel(lat, Math.floor(zoom * 2) / 2)));
  }

  private pushStations(): void {
    const all = stationFeatures(this.o.stations, this.o.interchanges, (id) => this.caltrainRank.get(id), this.map.getZoom());
    this.source("stations")?.setData(this.systems.caltrain ? all : { type: "FeatureCollection", features: [] });
  }

  /** A system's lines as they sit side by side when it is the one on (lineFeatures' offsets and colours). */
  private partedLines(system: SystemId): PartedLines["lines"] {
    let lines = this.partLines.get(system);
    if (!lines) {
      const only = Object.fromEntries(Object.keys(this.systems).map((k) => [k, k === system])) as SystemsOn;
      lines = new Map(lineFeatures(this.o.network, only, system).features.map((f) => [f.properties.id, { offset: f.properties.offset, side: f.properties.side, color: f.properties.color }]));
      this.partLines.set(system, lines);
    }
    return lines;
  }

  /** The lines' offset and the trains' places for partK. */
  private applyPart(): void {
    for (const id of [LAYER.systemCasing, LAYER.systemLines, LAYER.soloStopCasing, LAYER.soloStops]) if (this.map.getLayer(id)) this.map.setPaintProperty(id, "line-offset", lineOffsetAt(this.partK));
    this.trainLayers?.setParted(this.soloOf ? { lines: this.partedLines(this.soloOf), k: this.partK } : null);
  }

  /**
   * The lines part (to 1) or close up (to 0) and the trains ride with them: one Glide, its length following the
   * widest line's distance (brake); at once under reduced motion.
   */
  private glidePart(to: 0 | 1, done?: () => void): void {
    if (this.partRaf) cancelAnimationFrame(this.partRaf);
    this.partRaf = 0;
    const from = this.partK;
    const lines = this.soloOf ? [...this.partedLines(this.soloOf).values()] : [];
    const widest = Math.max(0, ...lines.map((l) => Math.abs(l.offset) * SOLO_GAP_PX));
    const ms = this.reduced || from === to ? 0 : brake(widest * Math.abs(to - from));
    if (!ms) {
      this.partK = to;
      this.applyPart();
      return done?.();
    }
    const ease = curveFn("glide"), t0 = performance.now();
    const tick = (t: number) => {
      if (this.removed) return;
      const x = Math.min(1, Math.max(0, (t - t0) / ms));
      this.partK = from + (to - from) * ease(x);
      this.applyPart();
      if (x < 1) this.partRaf = requestAnimationFrame(tick);
      else (this.partRaf = 0), done?.();
    };
    this.partRaf = requestAnimationFrame(tick);
  }

  setSystems(on: SystemsOn, off: ReadonlySet<string> = this.linesOff): void {
    this.systems = on;
    this.linesOff = off;
    this.stage = this.stageAt(this.map.getZoom());
    // One system on: its lines part and its trains ride out to them. Back to several: they close up first, then
    // the lines take their system's colour again. From one system straight to another: the new one's, parted.
    const now = solo(on), was = this.soloOf;
    if (now && now !== was) {
      this.soloOf = now;
      this.partK = was ? 1 : 0;
      this.applyPart();
      if (!was) this.glidePart(1);
    } else if (now && now === was && this.partK < 1) {
      // Back to the one system while its lines were closing up: they part again from where they are.
      this.glidePart(1);
    } else if (!now && was) {
      this.glidePart(0, () => {
        if (solo(this.systems)) return;
        this.soloOf = null;
        this.pushNetwork();
        this.applyPart();
      });
    }
    // Not isStyleLoaded(): that is false whenever tiles are loading, and the switch would be dropped. Before the
    // map's load event there are no sources yet, and load pushes the current switches.
    this.pushNetwork();
    this.pushStations();
    this.source("caltrain")?.setData({ type: "FeatureCollection", features: on.caltrain ? [{ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: this.o.corridor.line.coords } }] : [] });
    if (this.pendingVehicles) this.trainLayers?.set(this.pendingVehicles.vehicles, on, this.pendingVehicles.picked, off);
    this.kick();
  }

  private corridorsWanted: string | null = null;
  setCorridors(station: string | null): void {
    this.corridorsWanted = station;
    if (station === this.corridorsFor) return;
    this.corridorsFor = station;
    const put = (data: Parameters<GeoJSONSource["setData"]>[0]) => {
      if (this.corridorsFor === station && !this.removed) this.source("corridors")?.setData(data);
    };
    if (!station) return put({ type: "FeatureCollection", features: [] });
    fetch(`/map/connections/${station}.json`)
      .then((res) => (res.ok ? res.json() : { type: "FeatureCollection", features: [] }))
      .then(put, () => {
        // Corridors are context; the map works without them.
      });
  }

  /** The station marks, one image per kind and theme, drawn from the kit's ConnectionMark; and each system's stop mark. */
  private async addIcons(theme: Theme): Promise<void> {
    const c = palette(theme);
    const colors: Record<SystemKey | "surface" | "ink", string> = { caltrain: c.ink, bart: c.bart, vta: c.vta, muni: c.muni, ferry: c.ferry, rail: c.rail, sacrt: c.sacrt, surface: c.surface, ink: c.ink };
    const icons = new Set(stationFeatures(this.o.stations, this.o.interchanges, (id) => this.caltrainRank.get(id), ZOOM.max).features.map((f) => f.properties.icon));
    const stops = (["bart", "vta", "muni", "ferry", "rail"] as const).map(async (system) => {
      const id = `${STOP_ICON}${system}-${theme}`;
      if (this.map.hasImage(id)) return;
      const img = new Image(STOP_ICON_PX * ICON_RATIO, STOP_ICON_PX * ICON_RATIO);
      img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(stopIconSvg(c[system], c.surface, ICON_RATIO))}`;
      await img.decode();
      if (!this.map.hasImage(id) && !this.removed) this.map.addImage(id, img, { pixelRatio: ICON_RATIO });
    });
    await Promise.all([
      ...stops,
      ...[...icons].map(async (icon) => {
        const id = `${icon}-${theme}`;
        if (this.map.hasImage(id)) return;
        const m = /^st-(x?)-(.*)$/.exec(icon);
        if (!m) return;
        const systems = (m[2] ? m[2].split("-") : []) as SystemKey[];
        const px = ICON_PX * ICON_RATIO;
        const img = new Image(px, px);
        img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(connectionMarkSvg(systems, colors, { express: m[1] === "x", size: px }))}`;
        await img.decode();
        if (!this.map.hasImage(id) && !this.removed) this.map.addImage(id, img, { pixelRatio: ICON_RATIO });
      }),
    ]);
  }

  /**
   * A new theme recolours the layers in place. Not setStyle: its diff resets every GeoJSON source to the new style's
   * empty data, and the lines, stations and trains would vanish until something pushed them again.
   */
  setTheme(t: Theme): void {
    if (t === this.theme) return;
    this.theme = t;
    this.addIcons(t)
      .then(() => {
        if (this.removed || this.theme !== t) return;
        this.trainLayers?.setTheme(t);
        const next = buildStyle({ theme: t, tiles: `pmtiles://${this.o.tiles}`, glyphs: this.o.glyphs });
        for (const layer of next.layers) {
          if (!this.map.getLayer(layer.id)) continue;
          const paint = (layer.paint ?? {}) as Record<string, unknown>, layout = (layer.layout ?? {}) as Record<string, unknown>;
          for (const k of Object.keys(paint)) this.map.setPaintProperty(layer.id, k as never, paint[k] as never);
          for (const k of Object.keys(layout)) if (k !== "visibility") this.map.setLayoutProperty(layer.id, k as never, layout[k] as never);
        }
        // The new style's offsets are the parted ones: put the lines back where they are now.
        this.applyPart();
      })
      .catch(() => {});
  }

  /** Caltrain's trains near a point on the screen, each with its chip's box: what a press just off its button is weighed by. */
  private caltrainSpots(p: { x: number; y: number }): CaltrainSpot[] {
    if (!this.systems.caltrain) return [];
    const out: CaltrainSpot[] = [];
    for (const el of this.o.trains.querySelectorAll<HTMLElement>("[data-train]")) {
      const id = el.dataset.train ?? "", at = this.caltrainAt.get(id);
      if (!at) continue;
      const q = this.map.project(at);
      // Further off than any chip reaches: not laid out for nothing.
      if (Math.abs(q.x - p.x) > 120 || Math.abs(q.y - p.y) > 60) continue;
      const w = el.dataset.mode === "dot" ? 0 : chipWidth(el);
      const side = (el.dataset.side as ChipSide | undefined) ?? homeSide(el.dataset.direction);
      out.push({ id, x: q.x, y: q.y, ...(w && { chip: chipBox(q.x, q.y, side, w, el.dataset.picked !== undefined) }) });
    }
    return out;
  }

  /** How far off the nearest Caltrain station is whose painted mark or name is under a point, or null when none is. */
  private stationUnder(p: { x: number; y: number }): number | null {
    if (!this.up || !this.systems.caltrain) return null;
    let best: number | null = null;
    for (const f of this.map.queryRenderedFeatures([p.x, p.y], { layers: [LAYER.stations, LAYER.stationNames] })) {
      const st = this.o.stations.find((s) => s.id === String(f.properties?.id));
      if (!st) continue;
      const q = this.map.project(st.at), d = Math.hypot(q.x - p.x, q.y - p.y);
      if (best === null || d < best) best = d;
    }
    return best;
  }

  private stationNear(p: { x: number; y: number }): string | null {
    if (!this.up || !this.systems.caltrain) return null;
    const r = 16;
    const hits = this.map.queryRenderedFeatures([[p.x - r, p.y - r], [p.x + r, p.y + r]], { layers: [LAYER.stations, LAYER.stationNames] });
    let best: string | null = null, bestD = Infinity;
    for (const f of hits) {
      const st = this.o.stations.find((s) => s.id === String(f.properties?.id));
      if (!st) continue;
      const q = this.map.project(st.at);
      const d = (q.x - p.x) ** 2 + (q.y - p.y) ** 2;
      if (d < bestD) (best = st.id), (bestD = d);
    }
    return best;
  }

  // ── Caltrain's trains: DOM elements the island renders, placed here every frame ────────────────────────────────

  setTrains(trains: MapVehicle[]): void {
    // Back to the vehicles stream (a service older than the network view): its chips glide on their own.
    if (this.fromNetwork) {
      this.fromNetwork = false;
      this.pendingVehicles = null;
      this.trainLayers?.set([], this.systems, null, this.linesOff);
    }
    this.animator.update(trains, performance.now());
    this.kick();
  }

  setVehicles(vehicles: NetworkVehicle[], picked: string | null): void {
    this.pendingVehicles = { vehicles, picked };
    this.fromNetwork = true;
    this.trainLayers?.set(vehicles, this.systems, picked, this.linesOff);
    this.setPicked(picked);
  }

  setPicked(id: string | null): void {
    if (id === this.picked) return;
    this.picked = id;
    // A new pick: placed now, from the last frame, so its badge never shows where the last one was.
    this.placeBadge(screenOf(this.o.container, (p) => this.map.project(p)));
    this.kick();
  }

  redraw(): void {
    if (this.removed) return;
    if (this.raf) cancelAnimationFrame(this.raf);
    this.frame(performance.now());
  }

  vehiclePositions(): DrawnVehicle[] {
    return this.trainLayers?.positions() ?? [];
  }

  private kick = () => {
    if (!this.raf && !this.removed) this.raf = requestAnimationFrame(this.frame);
  };

  private frame = (now: number) => {
    this.raf = 0;
    const { trains, moving } = this.animator.frame(now);
    // From the network view, a chip rides its dot (the layers' last frame); otherwise the animator's glide.
    this.caltrainAt = this.fromNetwork
      ? new Map(this.vehiclePositions().filter((d) => d.system === "caltrain").map((d) => [d.id, d.at]))
      : new Map(trains.map((t) => [String(t.position.train), t.at]));
    // The map's size is read once, before any write: a read after a write would make the browser lay out again.
    const on = screenOf(this.o.container, (p) => this.map.project(p));
    // Not while the map moves (a pan carries the names and the chips together; the look on idle follows a zoom).
    const judge = this.judgeDue || (!this.moving && now - this.judgedAt >= JUDGE_MS);
    if (judge) (this.judgedAt = now), (this.judgeDue = false);
    placeChips(this.o.trains, this.caltrainAt, this.systems.caltrain ? on : () => null, judge ? this.namesUnder : null);
    this.placeBadge(on);
    const gliding = this.placeCard(now);
    if (moving || this.moving || gliding) this.kick();
  };

  /** Where the card's train was drawn on the last frame, any system's. */
  private drawnAt(id: string): LngLat | undefined {
    if (this.fromNetwork) return this.vehiclePositions().find((d) => d.id === id)?.at;
    return this.systems.caltrain ? this.caltrainAt.get(id) : undefined;
  }

  /**
   * The card's host beside its train (placeCard), every frame: hidden when its train isn't in the visible map. A new
   * train or a flip Glides there, its length from the distance; under reduced motion it jumps. True while gliding.
   */
  private placeCard(now: number): boolean {
    const el = this.o.card;
    if (!el) return false;
    const id = this.cardFor;
    const at = id ? this.drawnAt(id) : undefined;
    const card = el.firstElementChild as HTMLElement | null;
    if (!id || !at || !card) {
      // No train: the host stays where it was while its card Departs (usePresence), then holds nothing.
      if (id) el.style.visibility = "hidden";
      else {
        // The next card Arrives where its own train is, not gliding from this one's place.
        this.cardSide = undefined;
        this.cardAt = this.cardGlide = null;
      }
      return false;
    }
    // Reads first (the card's size, the things it keeps clear of), then the one write.
    const box = this.o.container.getBoundingClientRect();
    const rel = (r: DOMRect): Rect => ({ left: r.left - box.left, top: r.top - box.top, right: r.right - box.left, bottom: r.bottom - box.top });
    const avoid = this.o.avoid ? [...(this.o.container.parentElement?.querySelectorAll(this.o.avoid) ?? [])].map((a) => rel(a.getBoundingClientRect())).filter((r) => r.right > r.left && r.bottom > r.top) : [];
    const { width, height, padding: p } = this.viewport;
    const mark = this.map.project(at);
    const marks = this.vehiclePositions().filter((d) => d.id !== id).map((d) => this.map.project(d.at));
    const place = placeCard({ mark, width: card.offsetWidth || 296, height: card.offsetHeight || 240, bounds: { left: p.left, top: p.top, right: width - p.right, bottom: height - p.bottom }, avoid, marks, was: this.cardSide });
    if (!place) {
      el.style.visibility = "hidden";
      return false;
    }
    const moved = this.cardAt && (place.side !== this.cardSide || el.dataset.cardFor !== id);
    if (moved && !this.reduced && this.cardAt) this.cardGlide = { from: this.cardAt, start: now, ms: brake(Math.hypot(place.x - this.cardAt.x, place.y - this.cardAt.y)) };
    this.cardSide = place.side;
    let q: Point = place;
    let gliding = false;
    if (this.cardGlide) {
      const t = Math.min(1, (now - this.cardGlide.start) / this.cardGlide.ms);
      const k = GLIDE_CURVE(t);
      q = { x: this.cardGlide.from.x + (place.x - this.cardGlide.from.x) * k, y: this.cardGlide.from.y + (place.y - this.cardGlide.from.y) * k };
      if (t >= 1) this.cardGlide = null;
      else gliding = true;
    }
    this.cardAt = q;
    el.dataset.cardFor = id;
    el.dataset.cardSide = place.side;
    el.style.visibility = "visible";
    el.style.transform = `translate3d(${q.x.toFixed(1)}px, ${q.y.toFixed(1)}px, 0)`;
    return gliding;
  }

  /** How many station names (any system's, as the map placed them) a box on the screen meets. */
  private namesUnder = (b: Box): number => {
    try {
      // Less the names' own padding (style.ts, `text-padding`): a chip may touch the air round a name, not its letters.
      const p = NAME_PADDING;
      return this.map.queryRenderedFeatures([[b.left + p, b.top + p], [b.right - p, b.bottom - p]], { layers: CHIPS_KEEP_OFF }).length;
    } catch {
      return 0; // the style isn't loaded yet
    }
  };

  /** Where the picked train was drawn on the last frame: any system's from the layers, or Caltrain's from the animator. */
  private pickedAt(): LngLat | undefined {
    const id = this.picked;
    if (id === null) return undefined;
    if (this.fromNetwork) return this.vehiclePositions().find((d) => d.id === id)?.at;
    return this.systems.caltrain ? this.caltrainAt.get(id) : undefined;
  }

  /**
   * The badge's host over the picked train, where it was drawn on the last frame. A pick not drawn yet keeps it
   * hidden; one that was placed and is no longer drawn (closed, finished, its system off) leaves it where the train
   * was while its badge Departs there, then hides it, so a badge that comes back never Arrives at that old place. Off
   * the map it is hidden.
   */
  private placeBadge(on: (p: LngLat) => { x: number; y: number } | null): void {
    const el = this.o.badge;
    const p = this.pickedAt();
    if (!p) {
      if (this.picked !== null && this.picked !== this.badgeFor) el.style.visibility = "hidden";
      else if (this.badgeFor !== null && this.badgeGone === undefined) {
        // usePresence's own limit for a Depart (DUR.stop): the badge has gone by then.
        this.badgeGone = setTimeout(() => {
          this.badgeGone = undefined;
          if (this.removed || this.pickedAt()) return;
          el.style.visibility = "hidden";
          this.badgeFor = null;
        }, DUR.stop);
      }
      return;
    }
    clearTimeout(this.badgeGone);
    this.badgeGone = undefined;
    this.badgeFor = this.picked;
    const q = on(p);
    el.style.visibility = q ? "visible" : "hidden";
    if (q) el.style.transform = `translate3d(${q.x.toFixed(1)}px, ${q.y.toFixed(1)}px, 0)`;
  }

  destroy(): void {
    this.removed = true;
    this.cardIntent.dispose();
    this.cardOff?.();
    clearTimeout(this.badgeGone);
    clearTimeout(this.judgeLater);
    if (this.raf) cancelAnimationFrame(this.raf);
    if (this.partRaf) cancelAnimationFrame(this.partRaf);
    this.trainLayers?.remove();
    this.map.remove();
  }
}
