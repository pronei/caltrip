// MapLibre for the live map: one map whose camera snaps between the Line and Area tiers (free zoom is not offered),
// the train layer fed by the vehicle feed, and the TrainChip labels placed beside the trains every frame.
// MapLibre, PMTiles and their worker and CSS are imported dynamically from here, so they load only on /map routes.
import type { GeoJSONSource, Map as MapLibreMap } from "maplibre-gl";
import type { Corridor } from "./corridor";
import { chipService, type LngLat, type MapVehicle } from "./model";
import { labelAnchor, MARKER_RADIUS, placeChips, screenDirection, sidesOf, type Box, type Pt } from "./collision";
import { distance, headingAround } from "./geo";
import { curveFn } from "@caltrip/ui";
import { GLIDE_MS, panMs, snapMs } from "./motion";
import { buildStyle, LABEL_OFFSET_EM, LAYER, markerColor, palette, type Theme } from "./style";
import { areaCamera, isPortrait, lineCamera, PORTRAIT_BEARING, type Camera, type Padding, type Tier } from "./tiers";
import { VehicleAnimator, type DrawnTrain } from "./vehicles";

export interface MapView {
  tier: Tier;
  stationId?: string;
  /** The rider pressed the Compass: keep north up even where the Line tier would turn. */
  northUp: boolean;
}

export interface MapOptions {
  container: HTMLElement;
  /** The stations and the drawn line. */
  corridor: Corridor;
  /** Holds one element per train with `data-train`; the controller positions them. */
  chips: HTMLElement;
  /** Hairline leaders from displaced chips to their markers. */
  leaders: SVGSVGElement;
  /** Absolute URL of the corridor's .pmtiles archive. */
  tiles: string;
  /** Read the archive in one request instead of by ranges: the small dev fixture, on hosts without byte serving. */
  tilesWhole: boolean;
  /** The basemap could not be read; the line, stations and trains still draw. */
  onBasemapError(): void;
  /** Absolute glyph URL template. */
  glyphs: string;
  theme: Theme;
  padding: Padding;
  view: MapView;
  reducedMotion: boolean;
  onStationTap(id: string): void;
  onSnap(direction: "in" | "out", at: LngLat | null): void;
  /** The camera the map is going to (on every snap) or has come to rest at. */
  onCamera(camera: Camera): void;
  onReady(): void;
}

let protocol: import("pmtiles").Protocol | null = null;

export async function createMap(options: MapOptions): Promise<LiveMapController> {
  const [ml, { PMTiles, Protocol }, { WholeFileSource }, worker] = await Promise.all([
    import("maplibre-gl"),
    import("pmtiles"),
    import("./tiles"),
    // Start fetching the worker alongside MapLibre itself rather than after it (the HTTP cache serves it to the Worker).
    import("maplibre-gl/dist/maplibre-gl-worker.mjs?url").then((w) => {
      fetch(w.default).catch(() => {});
      return w;
    }),
    // As a URL, so the stylesheet loads with the map instead of blocking the page's first paint.
    import("maplibre-gl/dist/maplibre-gl.css?url").then((css) => stylesheet(css.default)),
  ]);
  // MapLibre finds its worker relative to its own file, which a bundler moves; tell it where the worker went.
  ml.setWorkerUrl(worker.default);
  if (!protocol) {
    protocol = new Protocol();
    ml.addProtocol("pmtiles", protocol.tile);
  }
  // The dev fixture is read whole (issue #57); production tiles by range requests, PMTiles' default.
  if (options.tilesWhole) protocol.add(new PMTiles(new WholeFileSource(options.tiles)));
  return new LiveMapController(ml, options);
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

const SNAP_COOLDOWN_MS = 650;
/** At the Line tier only the Express stops and the South County stations a rider looks for are named (issue #24). */
const LINE_NAMES = new Set(["tamien", "blossom-hill", "morgan-hill", "gilroy"]);
const namedAt = (tier: MapView["tier"], s: { id: string; express: boolean }) => tier !== "line" || s.express || LINE_NAMES.has(s.id);
/** How far the Area tier may be dragged from its station before it settles back. */
const AREA_LEASH_METRES = 4500;

export class LiveMapController {
  private map: MapLibreMap;
  private animator: VehicleAnimator;
  private view: MapView;
  private padding: Padding;
  private theme: Theme;
  private reducedMotion: boolean;
  private raf = 0;
  private cameraMoving = false;
  private snapping = false;
  private slots = new Map<string, string>();
  private leaderEls = new Map<string, SVGLineElement>();
  private chipSizes = new WeakMap<HTMLElement, { w: number; h: number }>();
  private connectionsFor: string | null = null;
  private covered = new Set<string>();
  private coverKey = "";
  private labelPlace = new Map<string, { anchor: string; offset: [number, number] }>();
  /** The last frame's layout, for the dev-only diagnostics below. */
  private lastLayout: { segments: [Pt, Pt][]; chips: { id: string; box: Box }[]; hidden: string[] } = { segments: [], chips: [], hidden: [] };
  private lastSnap = 0;
  private wheel = { sum: 0, timer: 0 as ReturnType<typeof setTimeout> | 0 };
  private pinch: { start: number; done: boolean } | null = null;
  private resizeTimer: ReturnType<typeof setTimeout> | 0 = 0;
  private removed = false;
  private basemapFailed = false;
  /** Whether the train layer needs new data: after a feed update, and while (and just after) markers glide. */
  private trainsStale = true;

  constructor(
    ml: typeof import("maplibre-gl"),
    private o: MapOptions,
  ) {
    this.view = o.view;
    this.padding = o.padding;
    this.theme = o.theme;
    this.reducedMotion = o.reducedMotion;
    this.animator = new VehicleAnimator(o.corridor, curveFn("glide"), o.reducedMotion ? 0 : GLIDE_MS);
    const camera = this.cameraFor(o.view);
    this.map = new ml.Map({
      container: o.container,
      style: buildStyle({ theme: o.theme, tiles: `pmtiles://${o.tiles}`, glyphs: o.glyphs }),
      center: camera.center,
      zoom: camera.zoom,
      bearing: camera.bearing,
      // Attribution is part of the page, always visible above the sheet (LiveMap); MapLibre's control would sit under it.
      attributionControl: false,
      // Snapped tiers only: no free zoom, rotation or pitch. Pinch and wheel are read below and turned into snaps.
      scrollZoom: false,
      boxZoom: false,
      dragRotate: false,
      keyboard: false,
      doubleClickZoom: false,
      touchZoomRotate: false,
      touchPitch: false,
      pitchWithRotate: false,
      maxPitch: 0,
      dragPan: o.view.tier === "area",
      renderWorldCopies: false,
      fadeDuration: o.reducedMotion ? 0 : 180,
    });
    this.map.jumpTo({ ...camera, padding: this.padding });
    if (import.meta.env.DEV) (window as unknown as { __caltripMap?: LiveMapController }).__caltripMap = this;
    this.map.getCanvas().setAttribute("aria-hidden", "true");
    this.map.getCanvas().tabIndex = -1;

    this.map.setMissingStyleImageResolver((id) => this.addTrainImage(id));
    this.map.on("load", () => {
      this.pushStatic();
      this.loadConnections();
      this.o.onReady();
      this.o.onCamera(camera);
      this.kick();
    });
    this.map.on("movestart", () => {
      this.cameraMoving = true;
      this.kick();
    });
    this.map.on("move", this.kick);
    this.map.on("moveend", () => {
      this.cameraMoving = false;
      if (this.snapping) {
        this.snapping = false;
        this.o.chips.dataset.snapping = "false";
      }
      this.leash();
      this.kick();
    });
    // Labels are placed asynchronously; once the map settles, check again which names chips sit on.
    this.map.on("idle", () => {
      this.coverKey = "";
      this.kick();
    });
    this.map.on("error", (e) => {
      const { sourceId } = e as { sourceId?: string };
      if (sourceId !== "basemap" || this.basemapFailed) return;
      this.basemapFailed = true;
      console.warn("The basemap could not load; the line, stations and trains still show.", e.error?.message ?? "");
      this.o.onBasemapError();
    });
    this.map.on("click", (e) => this.tap(e.point));
    this.map.on("mousemove", (e) => {
      this.map.getCanvas().style.cursor = this.stationNear(e.point) ? "pointer" : "";
    });
    this.map.on("resize", this.onResize);
    o.container.addEventListener("wheel", this.onWheel, { passive: false });
    o.container.addEventListener("touchstart", this.onTouchStart, { passive: true });
    o.container.addEventListener("touchmove", this.onTouchMove, { passive: false });
    o.container.addEventListener("touchend", this.onTouchEnd, { passive: true });
  }

  // ── Camera ─────────────────────────────────────────────────────────────────────────────────────────────────────

  private cameraFor(view: MapView): Camera {
    const { clientWidth: w, clientHeight: h } = this.o.container;
    if (view.tier === "line" || !view.stationId) {
      const turn = !view.northUp && isPortrait(window.innerWidth, window.innerHeight);
      return lineCamera(this.o.corridor.line.coords, w, h, this.padding, turn ? PORTRAIT_BEARING : 0);
    }
    const area = areaCamera(this.o.corridor, view.stationId, w, h, this.padding);
    // The Station tier is the PlatformPlan, not tiles: the map dives a little further in as the plan fades up.
    return view.tier === "station" ? { ...area, zoom: area.zoom + 2 } : area;
  }

  /** Snaps to a tier (on the Arrive curve over snapMs, which follows the zoom distance; at once with reduced motion). */
  setView(view: MapView, animate = true): void {
    const changed = view.tier !== this.view.tier || view.stationId !== this.view.stationId;
    this.view = view;
    if (view.tier === "area") this.map.dragPan.enable();
    else this.map.dragPan.disable();
    const camera = this.cameraFor(view);
    const duration = animate && !this.reducedMotion ? snapMs(this.map.getZoom(), camera.zoom) : 0;
    if (changed && duration) {
      this.snapping = true;
      this.o.chips.dataset.snapping = "true";
    }
    this.pushStations(camera.bearing);
    this.loadConnections();
    this.o.onCamera(camera);
    this.map.easeTo({ ...camera, padding: this.padding, duration, easing: curveFn("arrive"), essential: true });
  }

  setPadding(padding: Padding): void {
    this.padding = padding;
    const camera = this.cameraFor(this.view);
    this.map.jumpTo({ ...camera, padding });
    this.o.onCamera(camera);
  }

  setReducedMotion(reduced: boolean): void {
    this.reducedMotion = reduced;
    this.animator.setDuration(reduced ? 0 : GLIDE_MS);
  }

  setTheme(theme: Theme): void {
    if (theme === this.theme) return;
    this.theme = theme;
    this.map.setStyle(buildStyle({ theme, tiles: `pmtiles://${this.o.tiles}`, glyphs: this.o.glyphs }), { diff: true });
    this.map.once("styledata", () => {
      this.pushStatic();
      this.connectionsFor = null;
      this.loadConnections();
      this.covered.clear();
      this.coverKey = "";
      this.trainsStale = true;
      this.kick();
    });
  }

  private onResize = () => {
    if (this.resizeTimer) clearTimeout(this.resizeTimer);
    this.resizeTimer = setTimeout(() => {
      if (this.view.tier === "station") return;
      const camera = this.cameraFor(this.view);
      this.map.jumpTo({ ...camera, padding: this.padding });
      this.pushStations(camera.bearing);
      this.o.onCamera(camera);
    }, 120);
  };

  /** At the Area tier the map may be dragged to look around, but not wander off down the line. */
  private leash(): void {
    if (this.view.tier !== "area" || !this.view.stationId) return;
    const home = this.o.corridor.station(this.view.stationId);
    const c = this.map.getCenter();
    if (home && distance([c.lng, c.lat], home.at) > AREA_LEASH_METRES) {
      const from = this.map.project(c);
      const to = this.map.project(home.at);
      const duration = this.reducedMotion ? 0 : panMs(Math.hypot(to.x - from.x, to.y - from.y));
      this.map.easeTo({ center: home.at, duration, easing: curveFn("arrive") });
    }
  }

  // ── Gestures: pinch and wheel snap between tiers ───────────────────────────────────────────────────────────────

  private lngLatAt(clientX: number, clientY: number): LngLat {
    const r = this.o.container.getBoundingClientRect();
    const p = this.map.unproject([clientX - r.left, clientY - r.top]);
    return [p.lng, p.lat];
  }

  private snap(direction: "in" | "out", at: LngLat | null): void {
    const now = performance.now();
    if (now - this.lastSnap < SNAP_COOLDOWN_MS) return;
    this.lastSnap = now;
    this.o.onSnap(direction, at);
  }

  private onWheel = (e: WheelEvent) => {
    e.preventDefault();
    // Trackpad pinches arrive as ctrl+wheel with small deltas; mouse wheels as lines or larger pixel steps.
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1;
    this.wheel.sum += e.deltaY * unit * (e.ctrlKey ? 4 : 1);
    if (this.wheel.timer) clearTimeout(this.wheel.timer);
    this.wheel.timer = setTimeout(() => (this.wheel.sum = 0), 220);
    if (Math.abs(this.wheel.sum) >= 90) {
      const direction = this.wheel.sum < 0 ? "in" : "out";
      this.wheel.sum = 0;
      this.snap(direction, this.lngLatAt(e.clientX, e.clientY));
    }
  };

  private onTouchStart = (e: TouchEvent) => {
    if (e.touches.length === 2) this.pinch = { start: spread(e.touches), done: false };
  };

  private onTouchMove = (e: TouchEvent) => {
    if (!this.pinch || e.touches.length !== 2) return;
    e.preventDefault();
    if (this.pinch.done) return;
    const ratio = spread(e.touches) / this.pinch.start;
    if (ratio > 1.25 || ratio < 0.8) {
      this.pinch.done = true;
      const [a, b] = [e.touches[0], e.touches[1]];
      this.snap(ratio > 1 ? "in" : "out", this.lngLatAt((a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2));
    }
  };

  private onTouchEnd = (e: TouchEvent) => {
    if (e.touches.length < 2) this.pinch = null;
  };

  private stationNear(p: { x: number; y: number }): string | null {
    if (!this.map.isStyleLoaded()) return null;
    const r = 14;
    const hits = this.map.queryRenderedFeatures([[p.x - r, p.y - r], [p.x + r, p.y + r]], { layers: [LAYER.stations, LAYER.stationLabels] });
    let best: string | null = null, bestD = Infinity;
    for (const f of hits) {
      const s = this.o.corridor.station(String(f.properties?.id));
      if (!s) continue;
      const q = this.map.project(s.at);
      const d = (q.x - p.x) ** 2 + (q.y - p.y) ** 2;
      if (d < bestD) (best = s.id), (bestD = d);
    }
    return best;
  }

  private tap(p: { x: number; y: number }): void {
    const id = this.stationNear(p);
    if (id) this.o.onStationTap(id);
  }

  // ── Data ───────────────────────────────────────────────────────────────────────────────────────────────────────

  private source(id: string): GeoJSONSource | undefined {
    return this.map.getSource(id) as GeoJSONSource | undefined;
  }

  private pushStatic(): void {
    this.source("line")?.setData({ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: this.o.corridor.line.coords } });
    this.pushStations(this.map.getBearing());
  }

  /** Stations, with their labels put on the side of the line away from the chips, for the bearing the map will have. */
  private pushStations(mapBearing: number): void {
    const focused = this.view.tier === "line" ? null : this.view.stationId;
    const { stations, line } = this.o.corridor;
    this.source("stations")?.setData({
      type: "FeatureCollection",
      features: stations.map((s, i) => {
        const along = screenDirection(headingAround(line, s.measure), mapBearing);
        // At the two ends the line turns away, so the name goes beyond the end of the line instead.
        const side = i === 0 ? { x: -along.x, y: -along.y } : i === stations.length - 1 ? along : sidesOf(along).names;
        const { anchor, offset } = labelAnchor(side, LABEL_OFFSET_EM);
        this.labelPlace.set(s.id, { anchor, offset });
        const isFocused = s.id === focused;
        return {
          type: "Feature" as const,
          properties: { id: s.id, name: s.name, express: s.express, focused: isFocused, named: namedAt(this.view.tier, s), rank: isFocused ? 0 : s.express ? 1 : 2, anchor },
          geometry: { type: "Point" as const, coordinates: s.at },
        };
      }),
    });
  }

  private async loadConnections(): Promise<void> {
    const id = this.view.tier === "line" ? null : (this.view.stationId ?? null);
    if (id === this.connectionsFor) return;
    this.connectionsFor = id;
    let data: Parameters<GeoJSONSource["setData"]>[0] = { type: "FeatureCollection", features: [] };
    if (id) {
      try {
        const res = await fetch(`/map/connections/${id}.json`);
        if (res.ok) data = await res.json();
      } catch {
        // Connections are context; the map works without them.
      }
    }
    if (this.connectionsFor === id && !this.removed) this.source("connections")?.setData(data);
  }

  /** A feed update: markers glide to the new positions. */
  setVehicles(positions: MapVehicle[]): void {
    this.animator.update(positions, performance.now());
    this.trainsStale = true;
    this.kick();
  }

  /**
   * Draws a TrainMarker on request: dot in its service colour, `surface` ring, and a notch pointing up (north, before
   * rotation). Ids are the style's icon-image, "ct-train-<service>-<theme>", so each theme has its own colours.
   */
  private addTrainImage(id: string): void {
    const m = /^ct-train-(express|limited|local)-(light|dark)$/.exec(id);
    if (!m || this.map.hasImage(id)) return;
    const c = palette(m[2] as Theme);
    const fill = markerColor(c, m[1] as "express" | "limited" | "local");
    const ratio = Math.min(3, Math.max(1, Math.round(window.devicePixelRatio || 1)));
    const size = 24;
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = size * ratio;
    const g = canvas.getContext("2d");
    if (!g) return;
    g.scale(ratio, ratio);
    g.lineJoin = "round";
    g.fillStyle = fill;
    g.strokeStyle = c.surface;
    g.lineWidth = 1.6;
    g.beginPath();
    g.moveTo(12, 1.6);
    g.lineTo(16.2, 8);
    g.lineTo(7.8, 8);
    g.closePath();
    g.stroke();
    g.fill();
    g.beginPath();
    g.arc(12, 12, 5.9, 0, Math.PI * 2);
    g.fill();
    g.lineWidth = 1.8;
    g.stroke();
    this.map.addImage(id, g.getImageData(0, 0, canvas.width, canvas.height), { pixelRatio: ratio });
  }

  // ── Frames: markers and chips ──────────────────────────────────────────────────────────────────────────────────

  private kick = () => {
    if (!this.raf && !this.removed) this.raf = requestAnimationFrame(this.frame);
  };

  private frame = (now: number) => {
    this.raf = 0;
    if (!this.map.isStyleLoaded()) return void this.kick();
    const { trains, moving } = this.animator.frame(now);
    // A camera move alone leaves the trains where they are; only send the layer new positions when they change.
    if (this.trainsStale || moving) {
      this.source("trains")?.setData({
        type: "FeatureCollection",
        features: trains.map((t) => ({
          type: "Feature" as const,
          properties: { train: t.position.train, service: chipService(t.position.service), bearing: t.bearing },
          geometry: { type: "Point" as const, coordinates: t.at },
        })),
      });
    }
    this.trainsStale = moving; // one more frame after the glide ends, to land exactly on the new position
    this.layoutChips(trains);
    if (moving || this.cameraMoving) this.kick();
  };

  private layoutChips(trains: DrawnTrain[]): void {
    const els = new Map<string, HTMLElement>();
    for (const el of this.o.chips.querySelectorAll<HTMLElement>("[data-train]")) els.set(el.dataset.train ?? "", el);
    const hideAll = this.view.tier === "station" || this.snapping;
    const { clientWidth: w, clientHeight: h } = this.o.container;
    // Chips may reach a little past the camera's frame (into the room left for names at its ends), never under the chrome.
    const bounds = { left: this.padding.left - 8, top: this.padding.top - 22, right: w - this.padding.right + 8, bottom: h - this.padding.bottom };

    const placements = new Map<string, ReturnType<typeof placeChips>[number]>();
    if (!hideAll) {
      const project = (c: LngLat): Pt => {
        const p = this.map.project(c);
        return { x: p.x, y: p.y };
      };
      const { stations } = this.o.corridor;
      const pts = this.o.corridor.line.coords.map(project);
      const segments: [Pt, Pt][] = [];
      for (let i = 1; i < pts.length; i++) segments.push([pts[i - 1], pts[i]]);
      const zoom = this.map.getZoom();
      const grow = Math.max(0, Math.min(1, (zoom - 8) / 5));
      const dots = [
        ...stations.map((s) => ({ ...project(s.at), r: (s.express ? 6 : 3.5) + grow * 3 })),
        ...trains.map((t) => ({ ...project(t.at), r: MARKER_RADIUS })),
      ];
      const bearing = this.map.getBearing();
      const requests = trains.flatMap((t) => {
        const id = String(t.position.train);
        const el = els.get(id);
        if (!el) return [];
        const at = project(t.at);
        if (at.x < bounds.left || at.x > bounds.right || at.y < bounds.top || at.y > bounds.bottom) return [];
        let size = this.chipSizes.get(el);
        if (!size) this.chipSizes.set(el, (size = { w: el.offsetWidth || 34, h: el.offsetHeight || 20 }));
        const along = screenDirection(t.lineHeading, bearing);
        return [{ id, at, along, side: sidesOf(along).chips, width: size.w, height: size.h }];
      });
      const soft = this.labelBoxes(project, zoom);
      for (const p of placeChips(requests, { segments, dots, bounds, soft }, this.slots)) placements.set(p.id, p);
      this.lastLayout = {
        segments,
        chips: [...placements.values()].filter((p) => p.visible).map((p) => {
          const r = requests.find((q) => q.id === p.id)!;
          return { id: p.id, box: { left: p.x, top: p.y, right: p.x + r.width, bottom: p.y + r.height } };
        }),
        hidden: [...placements.values()].filter((p) => !p.visible).map((p) => p.id),
      };
    }

    for (const [id, el] of els) {
      const p = placements.get(id);
      const visible = Boolean(p?.visible);
      el.style.visibility = visible ? "visible" : "hidden";
      if (p && visible) {
        el.style.transform = `translate3d(${Math.round(p.x)}px, ${Math.round(p.y)}px, 0)`;
        this.slots.set(id, p.slot);
      } else this.slots.delete(id);
      this.drawLeader(id, visible ? (p?.leader ?? null) : null);
    }
    // Trains that have left service take their leader and remembered spot with them.
    for (const [id, el] of this.leaderEls) if (!els.has(id)) el.remove(), this.leaderEls.delete(id);
    for (const id of this.slots.keys()) if (!els.has(id)) this.slots.delete(id);
    this.coverLabels([...placements.values()].filter((p) => p.visible));
  }

  /**
   * Where station names are, roughly: the style's anchor and offset, and Archivo SemiBold's average advance (0.56 em)
   * with names over 9 em wrapped onto two lines as MapLibre does. Chips pay to cover them: Express names more.
   */
  private labelBoxes(project: (c: LngLat) => Pt, zoom: number): { box: Box; cost: number }[] {
    const t = Math.max(0, Math.min(1, (zoom - 8) / 5));
    const focused = this.view.tier === "line" ? null : this.view.stationId;
    return this.o.corridor.stations.flatMap((s) => {
      const place = this.labelPlace.get(s.id);
      if (!place || !namedAt(this.view.tier, s)) return [];
      const size = (s.id === focused ? 13 : 11) + 2 * t;
      const ems = s.name.length * 0.56;
      const lines = ems > 9 ? 2 : 1;
      const w = (lines === 2 ? Math.max(...splitInTwo(s.name).map((l) => l.length)) * 0.56 : ems) * size;
      const h = lines * size * 1.2;
      const p = project(s.at);
      const x = p.x + place.offset[0] * size, y = p.y + place.offset[1] * size;
      const left = place.anchor.includes("left") ? x : place.anchor.includes("right") ? x - w : x - w / 2;
      const top = place.anchor.startsWith("top") ? y : place.anchor.startsWith("bottom") ? y - h : y - h / 2;
      return [{ box: { left, top, right: left + w, bottom: top + h }, cost: s.id === focused ? 120 : s.express ? 45 : 20 }];
    });
  }

  /** Hides the station names that chips now sit on (names show where they fit; trains come first). */
  private coverLabels(chips: ReturnType<typeof placeChips>): void {
    const key = chips.map((p) => `${p.id}:${Math.round(p.x / 4)}:${Math.round(p.y / 4)}`).join("|");
    if (key === this.coverKey) return;
    this.coverKey = key;
    const next = new Set<string>();
    for (const p of chips) {
      const el = this.o.chips.querySelector<HTMLElement>(`[data-train="${p.id}"]`);
      const size = el ? this.chipSizes.get(el) : undefined;
      const [w, h] = [size?.w ?? 34, size?.h ?? 20];
      for (const f of this.map.queryRenderedFeatures([[p.x - 2, p.y - 2], [p.x + w + 2, p.y + h + 2]], { layers: [LAYER.stationLabels] })) {
        if (!f.properties?.focused) next.add(String(f.properties?.id));
      }
    }
    for (const id of this.covered) if (!next.has(id)) this.map.setFeatureState({ source: "stations", id }, { covered: false });
    for (const id of next) if (!this.covered.has(id)) this.map.setFeatureState({ source: "stations", id }, { covered: true });
    this.covered = next;
  }

  private drawLeader(id: string, leader: [Pt, Pt] | null): void {
    let el = this.leaderEls.get(id);
    if (!leader) {
      if (el) el.style.visibility = "hidden";
      return;
    }
    if (!el) {
      el = document.createElementNS("http://www.w3.org/2000/svg", "line");
      this.o.leaders.appendChild(el);
      this.leaderEls.set(id, el);
    }
    el.style.visibility = "visible";
    el.setAttribute("x1", leader[0].x.toFixed(1));
    el.setAttribute("y1", leader[0].y.toFixed(1));
    el.setAttribute("x2", leader[1].x.toFixed(1));
    el.setAttribute("y2", leader[1].y.toFixed(1));
  }

  /** Dev diagnostics: what the last frame drew, and the map, for tests driving the page. */
  debug() {
    return { ...this.lastLayout, view: this.view, zoom: this.map.getZoom(), bearing: this.map.getBearing(), covered: [...this.covered], map: this.map };
  }

  remove(): void {
    this.removed = true;
    if (this.raf) cancelAnimationFrame(this.raf);
    if (this.resizeTimer) clearTimeout(this.resizeTimer);
    this.o.container.removeEventListener("wheel", this.onWheel);
    this.o.container.removeEventListener("touchstart", this.onTouchStart);
    this.o.container.removeEventListener("touchmove", this.onTouchMove);
    this.o.container.removeEventListener("touchend", this.onTouchEnd);
    for (const el of this.leaderEls.values()) el.remove();
    this.map.remove();
  }
}

/** A name broken at the space nearest its middle, as a label wraps. */
function splitInTwo(name: string): string[] {
  const spaces = [...name.matchAll(/ /g)].map((m) => m.index ?? 0);
  if (!spaces.length) return [name];
  const cut = spaces.reduce((a, b) => (Math.abs(b - name.length / 2) < Math.abs(a - name.length / 2) ? b : a));
  return [name.slice(0, cut), name.slice(cut + 1)];
}

function spread(t: TouchList): number {
  return Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY) || 1;
}
