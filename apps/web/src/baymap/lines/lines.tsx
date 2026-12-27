// The Lines mode (WP30, WP31): the diagram's region, its three sizes and the two zoom buttons that step them, and the
// Lines pane's two parts (a picked station's card and the strip). /map/lines/ ships it in its first script
// (islands/BayMapLines.tsx); the other map pages load it after hydration (../modes.ts).
// The drawing is not in this module's tree: on /map/lines/ it is the page's HTML (BayMapPage.astro renders ./Diagram
// on the server and the island hands it here as `children`), so the layout and the drawing code are in no first
// script. ./live.tsx, the lazy part, fetches the model (/map/diagram.json) once script runs and draws it again with
// every train on it (WP31), the picks, and the lines switched on; it also holds the strip and the station card, so
// none of them is in any page's first script either.
// Size: this module imports nothing at run time from the core's modules (the island, ../systems, ../BayMap.module.css,
// ../../map/format, the kit's motion values), and ./live.tsx's drawing imports none either. A module the core shares
// with a mode is cut out of the core's chunks into one of its own, and each such cut cost every map page's first script
// some 150 B of gzip: the island hands in what it knows (`usual`, `live`, the Bay mode's `kit`), the step's timing is
// read from the tokens' CSS, and the zoom column restates the map's few rules (./lines.module.css).
import type { NetworkSystemStatus, NetworkVehicle } from "@caltrip/data/live/browser";
import type { SystemId } from "@caltrip/data/network";
import { SegmentedControl, Skeleton } from "@caltrip/ui";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import type { Heard } from "../../lib/heard";
import type { Corridor } from "../../map/corridor";
import type { MapStation, MapVehicle } from "../../map/model";
import type { BaySheetProps } from "../bay";
import type { LinesMode } from "../modes";
import type { SystemsOn } from "../systems";
import type { DiagramModel } from "./model";
import { readStop, withStop } from "./stop";
import l from "./lines.module.css";

type Live = typeof import("./live");

/** ./model.ts's sizes and their scales, restated: importing them would share the model into the first script (lines.test.tsx holds them equal). */
export const SIZES = ["network", "lines", "stops"] as const;
export type Size = (typeof SIZES)[number];
export const SCALE: Record<Size, number> = { network: 0.5, lines: 1, stops: 2 };
const SIZE_NAME: Record<Size, string> = { network: "Whole network", lines: "Lines", stops: "Every stop" };

/** The region's name (board 29, What a screen reader hears): the strip after it is every mark's keyboard form. */
export const REGION_NAME = "Diagram of Bay Area rail lines and ferries. It scrolls. Every train and station is also in the list after it, one line at a time.";
/** Why a step at either end does nothing (board 29, What a screen reader hears). */
export const END_SAID = { 1: "This is every stop. There is no larger size.", [-1]: "This is the whole network. There is no smaller size." } as const;
/** The polite line after a step: "Lines, size 2 of 3." */
export const sizeSaid = (size: Size) => `${SIZE_NAME[size]}, size ${SIZES.indexOf(size) + 1} of ${SIZES.length}.`;
/** The station the diagram opens at, on a desktop and a phone: San Francisco, at the top of the region. */
const OPEN_AT = "san-francisco";
/** Where the opening station's mark sits below the region's top: clear of the header (72) with room for its name. */
const OPEN_TOP = 120;
/** The picked card's name (../pane/labels.ts › PICKED_LABEL). */
export const PICKED_CARD = "The train you picked";
/** A picked station's card's name (./StationCard.tsx › STATION_LABEL, restated so this chunk doesn't hold the card). */
export const STATION_CARD = "The station you picked";
/** What keeps a mark clear of the controls when it is brought into view (board 29's scroll padding). */
const CLEAR = { top: 72, right: 72, bottom: 88, left: 16 };

/**
 * A CSS time in ms: "180ms" and ".18s" (the build minifies the tokens to seconds) are both 180; a bare number is ms;
 * `fallback` where there is none.
 */
export function cssMs(v: string, fallback: number): number {
  const t = v.trim(), n = parseFloat(t);
  return Number.isFinite(n) ? (/[^m]s$/.test(t) ? n * 1000 : n) : fallback;
}
/** A motion token's length in ms as the page's CSS has it (`--ct-dur-roll`), or `fallback` where it has none. */
const tokenMs = (el: Element, name: string, fallback: number) => cssMs(getComputedStyle(el).getPropertyValue(name), fallback);

/** The Bay pane's glance title and its failure line (pane/labels › BAY_TITLE, sheets › TIMETABLE_FAILED), restated: lines.test.tsx holds them equal. */
export const GLANCE_TITLE = "Trains on the Bay now";
export const GLANCE_FAILED = "The timetable couldn’t load here";

/**
 * The phone's glance on Lines until the Bay mode arrives (the island renders it in the sheet's glance): the Bay's title
 * and what its header says before the timetable, in pane/Glance's box, so the peek is a glance from the first paint
 * and nothing in it moves when the mode arrives. The glance is a button, so nothing in it is a link: where the head
 * offers the timetable's link, this says only what is missing (as pane/Glance does).
 */
export function LinesGlance(p: { clock: number | null; failed: boolean }) {
  return (
    <span className={l.glance}>
      <span>{GLANCE_TITLE}</span>{" "}
      <span>
        {p.clock !== null ? " " : p.failed ? GLANCE_FAILED : (
          <>
            <span className="ct-js-only">Loading the timetable…</span>
            <span className="ct-nojs-only">Train positions need script</span>
          </>
        )}
      </span>
    </span>
  );
}

// ── What the view and the pane share (WP31) ─────────────────────────────────────────────────────────────────────────

/**
 * What the island hands the Lines view and its pane once script runs: the picks, the trains, the phone's sheet and the
 * words, each from the core's own modules, so nothing here or in ./live.tsx imports them (see Size, above).
 */
export type LinesLive = {
  /** `?train=`, as the island holds it. */
  pick: string | null;
  /** `?stop=`: the picked station's id in the network file. */
  stop: string | null;
  /** The island's own pick (the card, the polite line, the address). */
  onPick(id: string | null): void;
  /** A station picked (its name said once) or let go. */
  onStop(id: string | null, name?: string): void;
  /**
   * What the map's layers get: the network view's vehicles with the timetable's Caltrain trains; with no network view,
   * Caltrain's trains as the timetable and 511 place them (`caltrainVehicles`); null until the page has heard.
   */
  vehicles: NetworkVehicle[] | null;
  /** Caltrain's trains as the island reads them (service, direction and place by number). */
  caltrain: MapVehicle[];
  /** The page's clock, in ms. */
  clock(): number;
  now: number;
  /** What the page has heard on the network stream: no count and no "none" until it has answered. */
  heard: Heard;
  status?: NetworkSystemStatus[];
  sheet: "peek" | "half" | "full";
  onSheet(h: "peek" | "half" | "full"): void;
  wide: boolean;
  reduced: boolean;
  /** The 30 stations (express, days) and what each changes for, for Caltrain's stops in the strip. */
  stations: MapStation[];
  interchanges: Record<string, SystemId[]>;
  corridor: Corridor;
  /**
   * The island's words (its train card's parts among them) and the names of any system's stops and lines: the
   * network file's, as the island knows them, or else the model's (Lines never fetches the network file).
   */
  words: {
    otherTrainParts: typeof import("../words").otherTrainParts;
    netMarkState: typeof import("../chips").netMarkState;
    systemName: Record<SystemId, string>;
    stationName(id: string): string | undefined;
    lineOf(id: string): { name: string; color: string } | undefined;
  };
};

/**
 * What the island hands in, once hydrated: the Bay sheet's own props (one object it builds for both, so the core's
 * first script names nothing twice; see Size, above) and the few Lines adds. Not the station pick, which is this
 * mode's own (`?stop=`, ./stop.ts), nor anything worked out from the rest: the view and the pane complete it
 * (`withStation`).
 */
export type IslandLive = Pick<
  BaySheetProps,
  "systems" | "lineSwitch" | "trains" | "picked" | "stations" | "interchanges" | "corridor" | "now" | "next" | "timeliness" | "status" | "reduced" | "stationName" | "lineOf" | "positionsHeard"
> & {
  /** `?train=`, as the island holds it. */
  pick: string | null;
  /** The island's own pick; `said`, when given, is the polite line's sentence in place of the island's own words. */
  onPick(id: string | null, said?: string): void;
  /** /map/diagram.json, for the pane (the view takes it as its own prop, before hydration too). */
  diagramUrl: string;
  /** The map's layers' list (islands/BayMap.tsx › vehiclesRef): null with no network view. */
  vehicles: NetworkVehicle[] | null;
  /** The page's clock, in ms. */
  clock(): number;
  sheet: "peek" | "half" | "full";
  onSheet(h: "peek" | "half" | "full"): void;
  wide: boolean;
  /** The island's words; the names are the sheet's `stationName` and `lineOf`. */
  words: Pick<LinesLive["words"], "otherTrainParts" | "netMarkState" | "systemName">;
};

/**
 * Board 29's sentence for another system's train picked on Lines, where a line is chosen by name: "Following the
 * Green line train to Daly City". Undefined for Caltrain's, or without the line's name: the island's own words then.
 */
export function linesPickSaid(p: Pick<LinesLive, "vehicles" | "words">, id: string): string | undefined {
  const v = p.vehicles?.find((x) => x.id === id);
  const name = v && v.system !== "caltrain" ? p.words.lineOf(v.line)?.name : undefined;
  if (!v || !name) return undefined;
  const line = v.system === "bart" && !/\bline$/i.test(name) ? `${name} line` : name;
  return `Following the ${line} ${v.system === "ferry" ? "boat" : "train"}${v.destination ? ` to ${v.destination}` : ""}`;
}

type BayModule = typeof import("../bay");
/** The Bay mode's parts the strip and the cards draw with: its pane parts and what ../bay.tsx names for Lines. */
export type LinesKit = BayModule["bay"]["pane"] & Pick<BayModule, "TrainList" | "changeFor" | "PickedCard" | "CloseMark" | "Key">;
/** The kit from the Bay mode's module, which the pane takes by import() (the mode is here already: it draws the pane). */
export const kitOf = (m: BayModule): LinesKit => ({ ...m.bay.pane, TrainList: m.TrainList, changeFor: m.changeFor, PickedCard: m.PickedCard, CloseMark: m.CloseMark, Key: m.Key });

/**
 * The line chosen in the strip, the marks ringed while a row has focus, the row that made the last pick, the station
 * picked (`?stop=`) and the polite line that said so; `atCard`, the train picked on the drawing at peek, whose card
 * the sheet was raised to: the strip leaves the list at that card rather than bring the train's row into view; `tab`,
 * the pane's tab shown (the owner's review, 2026-12-15): "line" at first, and again whenever a line is chosen or a
 * train picked.
 */
export type Shared = {
  line: string | null;
  ring: string | null;
  ringStop: string | null;
  from: HTMLElement | null;
  stop: string | null;
  said: { text: string; n: number };
  atCard: string | null;
  tab: LinesTab;
};
/** The Lines pane's two tabs, under the pick's card: the strip ("Line") and the system switches ("On the map"). */
export type LinesTab = "line" | "map";
let shared: Shared = { line: null, ring: null, ringStop: null, from: null, stop: null, said: { text: "", n: 0 }, atCard: null, tab: "line" };
const listeners = new Set<() => void>();
/** The view and the pane are siblings in the island: what one changes, the other draws. Never stored. */
export function share(next: Partial<Shared>): void {
  shared = { ...shared, ...next };
  for (const f of listeners) f();
}
export function useShared(): Shared {
  const [, tick] = useState(0);
  const seen = shared;
  useEffect(() => {
    const f = () => tick((n) => n + 1);
    listeners.add(f);
    // A child's effect runs before this one: what it shared on mount, before anyone listened, is drawn now.
    if (shared !== seen) f();
    return () => void listeners.delete(f);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return shared;
}

/**
 * A station picked on Lines, or let go: one pick at a time, so a train held is let go first (the island's own way,
 * its polite line and `?train=`); then the address says the station, and the view's polite line says it once.
 */
export function pickStop(pl: IslandLive, id: string | null, name?: string): void {
  if (id && pl.pick) pl.onPick(null);
  share({ stop: id, ...(id && name ? { said: { text: `Picked ${name}. Its card is at the top of the panel.`, n: shared.said.n + 1 } } : {}) });
  history.replaceState(history.state, "", withStop(new URL(location.href), id));
}

/**
 * Caltrain's trains as the map's layers get them with no network view: ../network.ts › timetableVehicles, restated
 * (importing it would cut it out of the core's chunk; lines.test.tsx holds the two equal). Where a train is between
 * its stations is the island's (`caltrain`), which the trains' layer reads (./Trains.tsx › islandOf).
 */
export function caltrainVehicles(trains: readonly MapVehicle[], corridor: Pick<Corridor, "measureOf">, at: number): NetworkVehicle[] {
  const asOf = new Date(at).toISOString();
  return trains.map((t) => ({
    id: String(t.train),
    system: "caltrain",
    line: "caltrain",
    alongM: corridor.measureOf(t),
    reverse: t.direction === "nb",
    asOf,
    source: "timetable",
    ...(t.between[0] === t.between[1] ? { standing: t.between[0] } : {}),
    provenance: "schedule",
  }));
}

/**
 * The island's part completed: the station pick this mode holds, a train's pick said with its line
 * (`linesPickSaid`), the trains with Caltrain's from the timetable where there is no network view, and the names of
 * another system's stops and lines from the model (`m`, once it is here) where the island has none.
 */
export function withStation(p: IslandLive, s: Shared, m?: DiagramModel | null): LinesLive {
  const out: LinesLive = {
    pick: p.pick,
    // One pick at a time, from the render a train is picked in: the store lets the station go only after paint
    // (LinesView's effect), and a press on that station before then would let it go rather than pick it.
    stop: p.pick ? null : s.stop,
    onPick: (id) => p.onPick(id, id ? linesPickSaid(out, id) : undefined),
    onStop: (id, name) => pickStop(p, id, name),
    vehicles: p.vehicles ?? (p.positionsHeard === "waiting" ? null : caltrainVehicles(p.trains, p.corridor, p.now)),
    caltrain: p.trains,
    clock: p.clock,
    now: p.now,
    heard: p.positionsHeard ?? "waiting",
    status: p.status,
    sheet: p.sheet,
    onSheet: p.onSheet,
    wide: p.wide,
    reduced: Boolean(p.reduced),
    stations: p.stations,
    interchanges: p.interchanges,
    corridor: p.corridor,
    words: {
      ...p.words,
      stationName: (id) => p.stationName?.(id) ?? m?.stations.find((x) => x.id === id)?.name,
      lineOf: (id) => p.lineOf?.(id) ?? m?.lines.find((x) => x.id === id),
    },
  };
  return out;
}

/** The part of the region a mark can be seen in: inside the controls' padding, clear of the desktop pane or the phone's sheet. */
export function visiblePart(region: HTMLElement): { left: number; top: number; right: number; bottom: number } {
  const r = region.getBoundingClientRect();
  const v = { left: r.left + CLEAR.left, top: r.top + CLEAR.top, right: r.right - CLEAR.right, bottom: r.bottom - CLEAR.bottom };
  const sheet = document.querySelector("#map-pane > *")?.getBoundingClientRect();
  if (sheet && sheet.width && sheet.height && sheet.left < r.right && sheet.right > r.left && sheet.top < r.bottom) {
    if (sheet.top > r.top + 8) v.bottom = Math.min(v.bottom, sheet.top - 16);
    else if (sheet.left <= r.left + 8) v.left = Math.max(v.left, sheet.right + 16);
    else v.right = Math.min(v.right, sheet.left - 16);
  }
  return v;
}

/** Scrolls the region so `el` sits in its visible part, if it doesn't already: a Glide, or at once under reduced motion. */
export function intoView(region: HTMLElement, el: Element, instant: boolean): void {
  const v = visiblePart(region), m = el.getBoundingClientRect();
  if (m.left >= v.left && m.right <= v.right && m.top >= v.top && m.bottom <= v.bottom) return;
  const left = region.scrollLeft + (m.left + m.width / 2) - (v.left + v.right) / 2;
  const top = region.scrollTop + (m.top + m.height / 2) - (v.top + v.bottom) / 2;
  if (instant || typeof region.scrollTo !== "function") {
    region.scrollLeft = left;
    region.scrollTop = top;
  } else region.scrollTo({ left, top, behavior: "smooth" });
}

/** A pick's mark on the drawing: its train, or its station's (a join's mark answers to any of its members). */
export function markOf(region: Element, id: string, kind: "train" | "station"): Element | null {
  const q = CSS.escape(id);
  if (kind === "train") return region.querySelector(`[data-train="${q}"]`);
  return region.querySelector(`[data-station="${q}"]`) ?? region.querySelector(`[data-join~="${q}"]`);
}

/** The sheet's list `el` is in: its nearest scrolling ancestor inside the pane. */
function listOf(el: HTMLElement): HTMLElement | null {
  for (let at = el.parentElement; at && at.id !== "map-pane"; at = at.parentElement) if (/(auto|scroll)/.test(getComputedStyle(at).overflowY)) return at;
  return null;
}

/** Scrolls the list `el` is in (the sheet's) so it sits 8px below its top, as the island does for the picked card. */
export function toListTop(el: HTMLElement): void {
  const at = listOf(el);
  if (at) at.scrollTop += el.getBoundingClientRect().top - at.getBoundingClientRect().top - 8;
}

/**
 * The pane's card that `sel` names brought to its list's top once it is drawn: looked for on the next frames (a pick's
 * card renders after the press), a few at most. Focus never moves.
 */
export function toCard(sel: string, tries = 6): void {
  requestAnimationFrame(() => {
    const el = document.querySelector<HTMLElement>(`#map-pane ${sel}`);
    if (el) toListTop(el);
    else if (tries > 1) toCard(sel, tries - 1);
  });
}

/** ...only if it isn't already wholly in the part of its list that shows. Focus never moves. */
export function intoList(el: HTMLElement): void {
  const at = listOf(el);
  if (!at) return;
  const r = el.getBoundingClientRect(), box = at.getBoundingClientRect();
  if (r.top < Math.max(box.top, 0) || r.bottom > Math.min(box.bottom, innerHeight)) toListTop(el);
}

/**
 * Focus to where a pick let go returns it (a strip row, the strip's heading): its tab's panel shown first (`ct-show`,
 * ./lines.tsx › Tabs), since a hidden panel can't take focus and it would drop to the page.
 */
export function showAndFocus(el: HTMLElement | null | undefined, how: FocusOptions = { preventScroll: true }): void {
  if (!el?.isConnected) return;
  el.dispatchEvent(new Event("ct-show", { bubbles: true }));
  el.focus(how);
}

export type LinesViewProps = {
  /** The page's own drawing, at the Lines size: /map/lines/'s server render. Absent on the other map pages. */
  children?: ReactNode;
  /** /map/diagram.json: the model ./live.tsx draws from. */
  diagramUrl: string;
  /** The systems switched on (../systems.ts): the drawing shows each one's lines and nothing of the others'. */
  systems: SystemsOn;
  /**
   * The lines of them switched off one by one (../lineSwitch.ts › Drawn, WP32): each loses its stroke, its name and the
   * stops only it serves, at once, and its bundle closes up.
   */
  off?: ReadonlySet<string>;
  /** They are the usual four with every line on (../systems.ts › isUsual), which the page's own drawing shows. */
  usual: boolean;
  reduced: boolean;
  /** A click on a link in the drawing that isn't a station's (the failed note's): the island's own handling. */
  onLink?(e: MouseEvent): void;
  /** WP31: the train's pick, the trains and the phone's sheet, from the island once it has hydrated. */
  live?: IslandLive;
};

/** The step under way: the point it is about, in the drawing's user units and on screen, and the size it leaves. */
type Step = { u: number; v: number; px: number; py: number; from: Size };

export function LinesView(p: LinesViewProps) {
  const [size, setSize] = useState<Size>("lines");
  const sizeRef = useRef(size);
  sizeRef.current = size;
  const [said, setSaidState] = useState({ text: "", n: 0 });
  const say = useCallback((text: string) => setSaidState((was) => ({ text, n: was.n + 1 })), []);
  const [live, setLive] = useState<{ part: Live; model: DiagramModel } | null>(null);
  const [failed, setFailed] = useState(false);
  const regionEl = useRef<HTMLDivElement>(null);
  const stepRef = useRef<Step | null>(null);
  const busyRef = useRef(false);
  const queuedRef = useRef<1 | -1 | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const openedRef = useRef(false);
  const reducedRef = useRef(p.reduced);
  reducedRef.current = p.reduced;
  const s = useShared();
  const pl = p.live && withStation(p.live, s, live?.model);
  const plRef = useRef(pl);
  plRef.current = pl;

  // The station in the address is read once the view is here, and let go when it goes (another view, another
  // shortcut): `?stop=` is Lines' own. The pane's tab isn't kept either: the next visit opens on Line.
  useEffect(() => {
    const id = readStop(location.search);
    if (id) share({ stop: id });
    return () => {
      if (shared.tab !== "line") share({ tab: "line" });
      if (!shared.stop) return;
      share({ stop: null });
      history.replaceState(history.state, "", withStop(new URL(location.href), null));
    };
  }, []);
  // A train picked lets the station go, from the address too (the island's `?train=` is the core's, `?stop=` this
  // mode's): one pick at a time, whether picked here or both in the address at load.
  const trainPick = pl?.pick;
  useEffect(() => {
    if (!trainPick || !shared.stop) return;
    share({ stop: null });
    history.replaceState(history.state, "", withStop(new URL(location.href), null));
  }, [trainPick]);

  // The live drawing: once the island hands in the trains and picks (WP31), or where the page's own can't be the one
  // shown (no drawing in the page, or other systems on).
  const want = Boolean(pl) || !p.children || !p.usual;
  useEffect(() => {
    if (!want || live || failed) return;
    let gone = false;
    import("./live")
      .then((part) => part.loadDiagram(p.diagramUrl).then((model) => !gone && setLive({ part, model })))
      .catch((err) => {
        console.warn("The Lines diagram could not load:", err);
        if (!gone) setFailed(true);
      });
    return () => {
      gone = true;
    };
  }, [want, live, failed, p.diagramUrl]);

  const root = () => regionEl.current?.querySelector<HTMLElement>("[data-diagram]") ?? null;

  /**
   * One size larger (1) or smaller (-1), about a point on screen (a gesture's) or the region's middle. Names that leave
   * Depart first; then the size changes in a Glide that keeps the point where it was; then names that appear Arrive.
   * Under reduced motion the size swaps at once about the same point. A step asked for while one runs follows it.
   */
  const step = useCallback((dir: 1 | -1, at?: { x: number; y: number }) => {
    const region = regionEl.current;
    if (!region) return;
    if (busyRef.current) {
      queuedRef.current = dir;
      return;
    }
    const from = sizeRef.current;
    const to = SIZES[SIZES.indexOf(from) + dir];
    if (!to) return say(END_SAID[dir]);
    const el = root();
    if (el) {
      const r = region.getBoundingClientRect(), b = el.getBoundingClientRect();
      const px = at?.x ?? r.left + region.clientWidth / 2, py = at?.y ?? r.top + region.clientHeight / 2;
      stepRef.current = { u: (px - b.left) / SCALE[from], v: (py - b.top) / SCALE[from], px, py, from };
    }
    if (reducedRef.current || !el) return setSize(to);
    busyRef.current = true;
    region.dataset.hold = to;
    timerRef.current = setTimeout(() => setSize(to), tokenMs(region, "--ct-dur-roll", 180));
  }, [say]);

  // The size reaches the drawing (the page's own takes it as an attribute; the live one as a prop), and the point the
  // step was about is put back where it was on screen; then the Glide from the old size, and the names that appear.
  useLayoutEffect(() => {
    const region = regionEl.current, el = root();
    if (!region || !el) return;
    el.setAttribute("data-size", size);
    if (!openedRef.current) {
      openedRef.current = true;
      const mark = el.querySelector(`[data-station="${OPEN_AT}"] path`) ?? el.querySelector(`[data-station="${OPEN_AT}"]`);
      if (mark) {
        const r = region.getBoundingClientRect(), m = mark.getBoundingClientRect();
        region.scrollLeft += m.left + m.width / 2 - (r.left + region.clientWidth / 2);
        region.scrollTop += m.top + m.height / 2 - (r.top + OPEN_TOP);
      }
    }
    const st = stepRef.current;
    if (!st || st.from === size) return;
    stepRef.current = null;
    const k = SCALE[size], b = el.getBoundingClientRect();
    region.scrollLeft += b.left + st.u * k - st.px;
    region.scrollTop += b.top + st.v * k - st.py;
    say(sizeSaid(size));
    let over = false;
    const done = () => {
      if (over) return;
      over = true;
      clearTimeout(timerRef.current);
      delete region.dataset.hold;
      delete region.dataset.glide;
      el.style.transform = el.style.transformOrigin = "";
      busyRef.current = false;
      const q = queuedRef.current;
      queuedRef.current = null;
      if (q) step(q);
    };
    if (reducedRef.current) return done();
    // The names the old size didn't show are held back until the Glide lands. The drawing starts at the old size's
    // scale about the step's point and Glides to its own (./lines.module.css has the transition and its twin).
    region.dataset.hold = st.from;
    el.style.transformOrigin = `${st.u * k}px ${st.v * k}px`;
    el.style.transform = `scale(${SCALE[st.from] / k})`;
    void el.getBoundingClientRect();
    region.dataset.glide = "";
    el.style.transform = "";
    timerRef.current = setTimeout(done, tokenMs(region, "--ct-dur-stop", 320));
  }, [size, live, say, step]);

  // Script runs: the strip (WP31) is the keyboard's way to every mark, so a Caltrain stop's link leaves the tab order.
  // Again whenever the drawing may have been made anew: a size, the live drawing arriving, a system switched (the live
  // drawing re-creates the marks of a system switched off and on).
  useLayoutEffect(() => {
    for (const a of regionEl.current?.querySelectorAll("a[data-station]") ?? []) a.setAttribute("tabindex", "-1");
  }, [size, live, p.systems, p.off, p.usual]);

  useEffect(() => () => clearTimeout(timerRef.current), []);

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const dir = e.key === "+" || e.key === "=" ? 1 : e.key === "-" || e.key === "_" ? -1 : 0;
    if (!dir) return;
    e.preventDefault();
    step(dir);
  };

  /** On a phone with the sheet at peek, a pick or a line chosen on the drawing raises it to half, at `what`: true if it did. */
  const raise = useCallback((what: string) => {
    if (!pl || pl.wide || pl.sheet !== "peek") return false;
    pl.onSheet("half");
    requestAnimationFrame(() => {
      const el = document.querySelector<HTMLElement>(`#map-pane ${what}`);
      if (el) toListTop(el);
    });
    return true;
  }, [pl]);

  /** A train's mark pressed (./Trains.tsx hands the id): picked, or let go if it was. */
  const onTrain = useCallback((id: string) => {
    if (!pl) return;
    const picking = pl.pick !== id;
    // A train picked shows the Line tab, where its row is.
    share({ from: null, atCard: null, ...(picking ? { tab: "line" as const } : {}) });
    pl.onPick(picking ? id : null);
    // The picked card's name (../pane/labels.ts › PICKED_LABEL, restated: lines.test.tsx holds them equal). Raised to
    // it, the list stays at the card: the strip doesn't then scroll to the train's row (./LineStrip.tsx).
    if (picking && raise(`[aria-label="${PICKED_CARD}"]`)) share({ atCard: id });
  }, [pl, raise]);

  /**
   * Everything else on the drawing, by delegation: a station's mark, its 44px target or its name picks it (a Caltrain
   * stop's link too: its card has the links to its Area and platforms); a stroke, a line's name or its end chip chooses the line in the strip; the
   * empty drawing lets a pick go. The trains' marks are their layer's own.
   */
  const onClick = (e: MouseEvent<HTMLDivElement>) => {
    const t = e.target as Element;
    if (!pl) return p.onLink?.(e);
    if (t.closest("[data-train]")) return;
    // A station's name is part of its target (board 23): it picks the station its mark is.
    const name = t.closest("[data-name-of]")?.getAttribute("data-name-of");
    const st = t.closest("[data-station]") ?? (name ? markOf(e.currentTarget, name, "station") : null);
    if (st) {
      e.preventDefault();
      const id = st.getAttribute("data-station")!;
      share({ from: null });
      const picking = pl.stop !== id;
      pl.onStop(picking ? id : null, live?.model.stations.find((x) => x.id === id)?.name);
      // As a train's: at peek, a station picked on the drawing raises the sheet to half at its card. Otherwise (the
      // pane from 900px, or the sheet already up) its card is brought to the list's top once it is drawn (board 6),
      // however far down the strip the list was: the polite line says the card is at the top of the panel.
      if (picking && !raise(`[aria-label="${STATION_CARD}"]`)) toCard(`[data-station-card="${CSS.escape(id)}"]`);
      return;
    }
    const ln = t.closest("[data-line], [data-line-name], [data-end], [data-chosen]");
    if (ln) {
      share({ line: ln.getAttribute("data-line") ?? ln.getAttribute("data-line-name") ?? ln.getAttribute("data-end") ?? ln.getAttribute("data-chosen"), tab: "line" });
      raise("[data-strip]");
      return;
    }
    if (t.closest("a")) return p.onLink?.(e);
    if (pl.pick) pl.onPick(null);
    if (pl.stop) pl.onStop(null);
  };

  // Escape lets a pick go, wherever focus is, and returns focus to the row that made it. One listener for the view's
  // life, reading the pick as last drawn: one added again after each render (an effect, after paint) missed a key
  // pressed straight after a pick.
  useEffect(() => {
    const onEsc = (e: globalThis.KeyboardEvent) => {
      const pl = plRef.current;
      if (e.key !== "Escape" || e.defaultPrevented || !pl || (!pl.pick && !pl.stop)) return;
      // Handled: the map's own Escape (../escape.ts) leaves the sheet for the next press.
      e.preventDefault();
      const from = shared.from;
      if (pl.pick) pl.onPick(null);
      if (pl.stop) pl.onStop(null);
      showAndFocus(from, {});
    };
    addEventListener("keydown", onEsc);
    return () => removeEventListener("keydown", onEsc);
  }, []);

  // A pick, or the row with focus, is brought into the visible part of the region if it is outside it: at once for
  // the pick the page opened with (board 29: it opens at Lines with the pick in view), else a Glide.
  const shownRef = useRef<string | null>(null);
  const openPickRef = useRef<string | null | undefined>(undefined);
  if (pl && openPickRef.current === undefined) openPickRef.current = pl.pick ?? pl.stop ?? readStop(location.search);
  useEffect(() => {
    const region = regionEl.current;
    if (!region || !live || !pl) return;
    const want = s.ring ? `t:${s.ring}` : s.ringStop ? `s:${s.ringStop}` : pl.pick ? `t:${pl.pick}` : pl.stop ? `s:${pl.stop}` : null;
    if (!want || want === shownRef.current) return;
    const mark = markOf(region, want.slice(2), want[0] === "t" ? "train" : "station");
    if (!mark) return;
    shownRef.current = want;
    const opening = openPickRef.current !== null && want.slice(2) === openPickRef.current;
    openPickRef.current = null;
    intoView(region, mark, opening || pl.reduced);
  });
  useEffect(() => {
    if (!s.ring && !s.ringStop && !pl?.pick && !pl?.stop) shownRef.current = null;
  });

  // Size by gesture (./gesture.ts, with the lazy part): a pinch, or ctrl and the wheel, steps the size about the point
  // under the fingers or the pointer. The buttons stay, so nothing depends on it.
  useEffect(() => {
    const region = regionEl.current;
    if (!region || !live?.part.attachSizeGesture) return;
    return live.part.attachSizeGesture(region, { step: (dir, at) => step(dir, at) });
  }, [live, step]);
  // Dragging pans the region (./gesture.ts › attachDrag, with the lazy part; the owner's review, 2026-12-15).
  useEffect(() => {
    const region = regionEl.current;
    if (!region || !live?.part.attachDrag) return;
    return live.part.attachDrag(region);
  }, [live]);

  const zoom = (dir: 1 | -1, name: string, d: string) => {
    const end = !SIZES[SIZES.indexOf(size) + dir], why = `lines-end-${dir > 0 ? "in" : "out"}`;
    return (
      <span className={l.step}>
        <button type="button" className={l.control} aria-label={name} aria-disabled={end || undefined} aria-describedby={end ? why : undefined} onClick={() => step(dir)}>
          <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d={d} /></svg>
        </button>
        {/* The reason: the button's description, shown beside it while it is hovered or has keyboard focus. */}
        {end ? <span id={why} className={`ct-sr ${l.why}`}>{END_SAID[dir]}</span> : null}
      </span>
    );
  };

  return (
    <>
      <div ref={regionEl} className={l.region} role="region" tabIndex={0} aria-label={REGION_NAME} data-lines-region="" onKeyDown={onKey} onClick={onClick}>
        <div className={l.stage}>
          {live ? (
            <live.part.LiveDiagram
              model={live.model}
              systems={p.systems}
              off={p.off}
              size={size}
              reduced={p.reduced}
              chosen={pl ? (s.line ?? "caltrain") : undefined}
              pickedStop={pl?.stop}
              ringedStop={s.ringStop}
              trains={pl ? { vehicles: pl.vehicles, caltrain: pl.caltrain, clock: pl.clock, picked: pl.pick, onPick: onTrain, ringed: s.ring } : undefined}
            />
          ) : p.children ?? (failed
              ? <p className={l.failed} role="status">The diagram couldn't load here. <a href="/map/lines/" data-load="">Open Lines</a></p>
              : <div className={l.waiting}><Skeleton variant="row" count={3} /></div>)}
        </div>
      </div>
      {/* The size steps need script; without it the diagram stays at the Lines size and the buttons aren't drawn. */}
      <nav className={`${l.column} ct-js-only`} aria-label="Diagram size">
        {zoom(1, "Zoom in", "M12 5v14M5 12h14")}
        {zoom(-1, "Zoom out", "M5 12h14")}
      </nav>
      <p className="ct-sr" role="status" data-size-said=""><span key={said.n}>{said.text}</span></p>
      {/* A station's pick, said once (a train's is the island's own polite line). */}
      <p className="ct-sr" role="status" data-stop-said=""><span key={s.said.n}>{s.said.text}</span></p>
    </>
  );
}

export type LinesPaneProps = {
  /**
   * "card": the pick's card, at the pane's top (board 2): a picked station's, or the picked train's (the Bay's own
   * card, named from the model too); "strip": one line stop by stop (board 26).
   */
  part: "card" | "strip";
  live: IslandLive;
  /** The Bay pane's On the map (its cards, the Key, Roads), for the "On the map" tab. */
  onTheMap?: ReactNode;
};

const PANEL = { line: "lines-panel-line", map: "lines-panel-map" } as const;
const TABS: { id: LinesTab; label: string; controls: string }[] = [
  { id: "line", label: "Line", controls: PANEL.line },
  { id: "map", label: "On the map", controls: PANEL.map },
];

/**
 * The pane's two tabs under the pick's card (the owner's review, 2026-12-15): the kit's SegmentedControl as a tablist
 * (arrow keys, Home and End), and one panel shown. Both panels stay drawn, the other `hidden`, so a card opened under
 * On the map is still open when the rider comes back to it, and nothing in the hidden one is reached by the keyboard.
 * "Line" is shown first, and again when a train is picked (the island's pick, from wherever it came). `ct-show`, sent
 * from inside a panel, shows that panel at once, before focus moves into it: the phone's Systems button sends it from
 * On the map's heading, and letting a pick go sends it from the row focus returns to (`showAndFocus`), so focus never
 * lands in the hidden panel and drops to the page.
 */
function Tabs({ tab, pick, line, onTheMap }: { tab: LinesTab; pick: string | null; line: ReactNode; onTheMap?: ReactNode }) {
  const map = useRef<HTMLDivElement>(null);
  const lineEl = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (pick) share({ tab: "line" });
  }, [pick]);
  useEffect(() => {
    const panels = [
      [map.current, lineEl.current, "map"],
      [lineEl.current, map.current, "line"],
    ] as const;
    const undo = panels.map(([el, other, id]) => {
      if (!el) return () => {};
      const show = () => {
        el.hidden = false;
        if (other) other.hidden = true;
        share({ tab: id });
      };
      el.addEventListener("ct-show", show);
      return () => el.removeEventListener("ct-show", show);
    });
    return () => undo.forEach((u) => u());
  }, []);
  return (
    <>
      <SegmentedControl className={l.tabs} label="Lines panel" items={TABS} value={tab} onChange={(id) => share({ tab: id as LinesTab })} />
      <div id={PANEL.line} ref={lineEl} role="tabpanel" aria-label="Line" hidden={tab !== "line"} data-tab-panel="line">{line}</div>
      <div id={PANEL.map} ref={map} role="tabpanel" aria-label="On the map" hidden={tab !== "map"} data-tab-panel="map">{onTheMap}</div>
    </>
  );
}

/**
 * The Lines pane's parts, in the Bay's pane (../bay.tsx takes them as `linesPane`): drawn by ./live.tsx, with the Bay
 * mode's kit (`kitOf`), once they and the model are here; until then the strip is the kit's Skeleton and the card the
 * train's without the model's names. The Bay mode is here already (it draws this pane), so its import() is the
 * island's own module, not a fetch. While the strip waits, the pane's foot after it waits too (./lines.module.css ›
 * .paneWait), so it doesn't move down when the strip arrives.
 */
export function LinesPane(p: LinesPaneProps) {
  const [got, setGot] = useState<{ part: Live; kit: LinesKit; model?: DiagramModel } | null>(null);
  const [failed, setFailed] = useState(false);
  const s = useShared();
  const url = p.live.diagramUrl;
  useEffect(() => {
    let gone = false;
    Promise.all([import("./live"), import("../bay")])
      .then(([part, bay]) => {
        const kit = kitOf(bay);
        if (!gone) setGot({ part, kit });
        return part.loadDiagram(url).then((model) => !gone && setGot({ part, kit, model }));
      })
      .catch(() => !gone && setFailed(true));
    return () => {
      gone = true;
    };
  }, [url]);
  const live = withStation(p.live, s, got?.model);
  if (p.part === "card") {
    // One pick holds at a time: a station's card while one is picked, else the train's (none without a pick).
    if (!got) return null;
    if (live.stop) return got.model ? <got.part.StationCard model={got.model} live={live} kit={got.kit} shared={s} systems={p.live.systems} off={p.live.lineSwitch?.off} /> : null;
    const { words: w } = live;
    return (
      <got.kit.PickedCard
        picked={p.live.picked}
        corridor={live.corridor}
        now={live.now}
        onClose={() => p.live.onPick(null)}
        next={p.live.next}
        timeliness={p.live.timeliness}
        reduced={live.reduced}
        stationName={w.stationName}
        feedOf={(id) => live.status?.find((x) => x.system === id)?.feed ?? "511"}
        lineOf={w.lineOf}
      />
    );
  }
  const line = !got?.model
    ? failed
      ? <p className={l.failed} role="status">The lines couldn't load here. <a href="/map/" data-load="">The Bay map</a> lists Caltrain's trains.</p>
      : <div className={l.paneWait} data-strip-wait=""><Skeleton variant="row" count={3} /></div>
    : (
      // The strip has the Bay's train key under it, as Caltrain trains now has.
      <>
        <got.part.Strip model={got.model} live={live} kit={got.kit} shared={s} systems={p.live.systems} off={p.live.lineSwitch?.off} />
        <got.kit.Key />
      </>
    );
  return <Tabs tab={s.tab} pick={p.live.pick} line={line} onTheMap={p.onTheMap} />;
}

/** What of the hand-off is the Bay sheet's own props (the island's `onPick`, with `said`, among them). */
export type IslandBay = Omit<IslandLive, "pick" | "diagramUrl" | "vehicles" | "clock" | "sheet" | "onSheet" | "wide" | "words">;

/**
 * The hand-off, built here from what the island passes in order, so the core's first script names none of its keys
 * (see Size, above): the Bay sheet's props, then `?train=`, /map/diagram.json, the map's layers' list, the page's
 * clock, the phone's sheet and its setter, whether the window is wide, and the island's words.
 */
export function islandLive(
  bay: IslandBay,
  pick: string | null,
  diagramUrl: string,
  vehicles: NetworkVehicle[] | null,
  clock: () => number,
  sheet: IslandLive["sheet"],
  onSheet: IslandLive["onSheet"],
  wide: boolean,
  words: IslandLive["words"],
): IslandLive {
  return { ...bay, pick, diagramUrl, vehicles, clock, sheet, onSheet, wide, words };
}

/** The Lines pane's parts as the Bay's sheet asks for them (../bay.tsx › linesPane). */
export const paneOf = (live: IslandLive) => (part: LinesPaneProps["part"], onTheMap?: ReactNode) => <LinesPane part={part} live={live} onTheMap={onTheMap} />;

/** The Lines mode, as the island takes it (../modes.ts). */
export const lines: LinesMode = { LinesView, LinesGlance, LinesPane, live: islandLive, pane: paneOf };
