// The live map island (/map, /map/<station>, /map/<station>/platforms): a free map of the Bay with Caltrain at its
// centre, Bay, Area and Station as shortcuts, a snap to a station, and a train that can be picked. It renders
// completely on the server (the SVG preview, the sheet with its lists and links); after hydration it reads the
// switches and the pick, runs the trains from the timetable and the live service, and loads MapLibre, from here only.
// This is the core every map page shares. Each page mounts it through its own entry (BayMapBay, BayMapArea,
// BayMapStation), which hands it that page's mode; the other two arrive after hydration (../baymap/modes.ts). So
// nothing here imports a mode's module (../baymap/bay, area, station, ConnectionsLive): what only one mode shows goes
// in that mode; what both the Bay's and the Area's first paint need (the glance, the picked card) stays here or in
// ../baymap/pane.
import type { Connection } from "@caltrip/data";
import type { ConnectionsView, NetworkVehicle, NetworkView, TripView, VehiclesView } from "@caltrip/data/live/browser";
import type { TrainHistoryFile } from "@caltrip/data/live/history";
import { SYSTEM_NAME, type SystemId } from "@caltrip/data/network";
import { brake, Icon, LiveDot, SegmentedControl, Sheet, Skeleton, TrainChip, reducedMotion, type SheetHeight } from "@caltrip/ui";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type FocusEvent, type MouseEvent, type ReactNode } from "react";
import type { BayMapController } from "../baymap/controller";
import { areaFraming, band, bayFraming, bayPoints, fit, parsePath, shortcutAt, shortcutPath, startBearing, WIDE, type Band, type Camera, type Extents, type Shortcut, type Viewport } from "../baymap/camera";
import { chipMode, markState, netMarkState } from "../baymap/chips";
import { caltrainFrom, pageOffsetMs, swatchColor, timetableVehicles } from "../baymap/network";
import { Preview } from "../baymap/Preview";
import { readPick, readStop, resolvePick, withPick, withStop, type Picked } from "../baymap/selection";
import type { PageNetwork, SystemLine } from "../baymap/server";
import { loadModes, SYSTEMS_HEADING, type Modes } from "../baymap/modes";
import { BAY_TITLE, PICKED_LABEL } from "../baymap/pane/labels";
import { ISLAND_ATTR, loadPane, PANE_ATTR, paneAway, savePane, type PaneChoice } from "../baymap/paneState";
import { TrafficRow, useTraffic } from "../baymap/TrafficRow";
import type { Drawn } from "../baymap/lineSwitch";
import type { LinesLive } from "../baymap/lines/lines";
type LineParts = typeof import("../baymap/lineParts");
import { defaults, isUsual, load, newlyOffScreen, save, solo, systemsLabel, type SystemsOn } from "../baymap/systems";
import { loadTimetable, type Timetable } from "../baymap/timetable";
import { TIMETABLE, untilTimetable, type TimetableWait } from "../baymap/sheets";
import { caltrainTitle, HHMM, howKnown, otherTrainParts, pickSaid as pickWords, sayHistory, systemOfPick, trainSaid, vehicleWords, whereIs } from "../baymap/words";
import type { Span } from "../baymap/history";
import s from "../baymap/BayMap.module.css";
import { createCorridor } from "../map/corridor";
import { cx } from "../map/format";
import { distance, metersPerPixel } from "../map/geo";
import { cardsFor } from "../map/connections";
import { chipService, type LngLat, type MapDeparture, type MapFirstPaint, type MapStation, type MapVehicle } from "../map/model";
import { boardAt, timetableFeed, vehiclesAt, withLiveVehicles, type TimetableFeed } from "../map/timetable";
import { ageSeconds, heardFrom, tooOld, useLive, useNow } from "../lib/live";
import { ACCEPT_REPLAY, LIVE_URL, SCENARIO } from "../lib/mode";
import type { LocateError } from "../lib/places";
import { currentTheme, storage } from "../baymap/device";

/** The Compass, the ScaleBar and the picked train's badge: drawn only once MapLibre has a camera, so they load with it. */
type Chrome = typeof import("../baymap/chrome");

/** What a page gives its entry: serializable, as island props must be. The entry adds the page's mode (`modes`). */
export type BayMapProps = {
  shortcut: Shortcut;
  stationId?: string;
  /** The Bay tiles: PMTILES_URL when set, otherwise the committed dev fixture. */
  tiles: string;
  /** The tiles are the dev fixture: read it whole, since a host may not serve byte ranges (#57). */
  tilesWhole: boolean;
  /** The 30 stations, from @caltrip/data, with their places on the line. */
  stations: MapStation[];
  interchanges: Record<string, SystemId[]>;
  /** Each system's 511 operator ids, from the network file: the Area matches a connection card to its system by them. */
  operators: Partial<Record<SystemId, string[]>>;
  /** Each on-at-first system's lines, thinned, for the first-paint SVG. */
  preview: { system: SystemId; d: LngLat[] }[];
  /** Each system's lines inside the ring of the Bay, as a hull: what Bay frames, before the network file loads. */
  extents: Extents;
  /** Systems with no lines in this week's data. */
  empty: SystemId[];
  /** Each system's lines by id, name and colour, for its key and its line chips. */
  systemLines: Partial<Record<SystemId, SystemLine[]>>;
  first: MapFirstPaint;
  notices: Record<string, string[]>;
  connections: Record<string, Connection[]>;
  /** The saved trip's origin: where Area and Station go when no station is in view. */
  home: string;
  timetableUrl: string;
  networkUrl: string;
  /** The Lines diagram's model, for its lazy part (baymap/lines/live.tsx). */
  diagramUrl: string;
  liveAgeSeconds?: number;
};

export function mapTitle(shortcut: Shortcut, name?: string): string {
  if (shortcut === "lines") return "Lines · Live map · Caltrip";
  if (shortcut === "bay" || !name) return "Live map · Caltrip";
  return shortcut === "area" ? `${name} · Live map · Caltrip` : `${name} platforms · Live map · Caltrip`;
}

/**
 * What a train's card (lazy, in ../baymap/chrome) shares with the pane, handed in so its chunk imports none of the pane's
 * modules. The kind tile, the kit's TrainMark and the next stop come from the modes' `pane` (../baymap/pane/part.ts): the core
 * imports none of them, or the pane's stylesheet would be cut differently for the page and for its script, and load twice.
 */
const CARD_PARTS = { caltrainTitle, HHMM, howKnown, otherTrainParts, whereIs, markState, netMarkState };
const MAP_FAILED = "The map couldn't load here. The lists below have everything it shows.";
const NO_LINES: ReadonlySet<string> = new Set();
const LOCATE_SAID: Record<LocateError, string> = {
  refused: "Location is turned off for this site. Allow it in your browser’s settings to see where you are.",
  unavailable: "Your device couldn’t tell where you are. Try again in a moment.",
  timeout: "Finding your location took too long. Try again.",
  unsupported: "This browser can’t share your location.",
  offline: "Your device couldn’t tell where you are. Try again in a moment.",
};

/**
 * The desktop pane's timing, for BayMap.module.css: it Arrives in the braking distance of its 400px (and Departs in
 * three quarters of it, there). Handed over as a value, as the kit hands brake() times to its own CSS (--ct-ms). Its
 * button's name waits the kit's rest (--ct-dur-rest), as a system card's peek does.
 */
const PANE_TIMES = { "--pane-ms": `${brake(400)}ms` } as CSSProperties;

/**
 * The pane's choice on the document element, where the page's head put it before first paint (BayMapPage.astro):
 * BayMap.module.css moves the pane and the chrome on it at once, so the frame the camera reads is already the new one.
 */
function showPane(c: PaneChoice): void {
  if (c === "away") document.documentElement.setAttribute(PANE_ATTR, "away");
  else document.documentElement.removeAttribute(PANE_ATTR);
}

/** The list `el` is in: its nearest scrolling ancestor short of `within` (the shell, which never scrolls). */
function listOf(el: HTMLElement, within: Element | null): HTMLElement | null {
  for (let at = el.parentElement; at && at !== within; at = at.parentElement) if (/(auto|scroll)/.test(getComputedStyle(at).overflowY)) return at;
  return null;
}

/** Scrolls the list `el` is in (not the shell, which never scrolls) so it sits 8px below the list's top. */
function toTopOfList(el: HTMLElement, within: Element | null): void {
  const at = listOf(el, within);
  if (at) at.scrollTop += el.getBoundingClientRect().top - at.getBoundingClientRect().top - 8;
}

/** ...only if it isn't already wholly in the part of its list that shows. */
function intoList(el: HTMLElement, within: Element | null): void {
  const at = listOf(el, within);
  if (!at) return;
  const r = el.getBoundingClientRect(), box = at.getBoundingClientRect();
  if (r.top < Math.max(box.top, 0) || r.bottom > Math.min(box.bottom, innerHeight)) toTopOfList(el, within);
}

/** The station nearest a point, for the Area and Station shortcuts when nothing is snapped. */
function nearest(stations: MapStation[], at: LngLat): string {
  let best = stations[0];
  for (const st of stations) if (distance(st.at, at) < distance(best.at, at)) best = st;
  return best.id;
}

/** `children`: the Lines drawing in the page's HTML, on /map/lines/ only (islands/BayMapLines.tsx). */
export default function BayMap(p: BayMapProps & { modes: Modes; children?: ReactNode }) {
  const { stations, interchanges, first, home } = p;
  const corridor = useMemo(() => createCorridor(stations), [stations]);
  // The page's own mode from its entry, the same on the server and at hydration; the other two once loadModes has them.
  const [modes, setModes] = useState<Modes>(p.modes);
  /** loadModes has finished: a mode still missing now couldn't load. */
  const [modesTried, setModesTried] = useState(false);
  // Lines draws no map: MapLibre waits until a rider leaves it, as it does on Station.
  const [mode, setMode] = useState<"map" | "lines" | "station">(p.shortcut === "station" || p.shortcut === "lines" ? p.shortcut : "map");
  const [stationOf, setStationOf] = useState(p.stationId ?? home);
  const [snapped, setSnapped] = useState<string | null>(p.shortcut === "area" ? (p.stationId ?? null) : null);
  const [systems, setSystems] = useState<SystemsOn>(defaults);
  /** The lines switched off one by one (WP32): with `systems`, what both pictures draw (../baymap/lineSwitch.ts › Drawn). */
  const [linesOff, setLinesOff] = useState<ReadonlySet<string>>(NO_LINES);
  /**
   * The line switches' chunk (../baymap/lineParts.ts), once it has come after hydration: the rule every switch goes
   * through, the lines kept on the device, and the chips each pinned card holds. A ref: the lines it loads are state,
   * so its coming renders the chips too.
   */
  const lineRule = useRef<LineParts | null>(null);
  const [pick, setPick] = useState<string | null>(null);
  /** A station picked on Lines (`?stop=`, WP31): one pick at a time, so it and `pick` never both hold one. */
  const [stop, setStop] = useState<string | null>(null);
  /** Every station's name from the Lines diagram's model, for another system's train before the network file is here. */
  const [diagramNames, setDiagramNames] = useState<ReadonlyMap<string, string> | null>(null);
  const [positions, setPositions] = useState<MapVehicle[]>(first.vehicles);
  const [clock, setClock] = useState<number | null>(() => (first.now ? Date.parse(first.now) : null));
  const [timetable, setTimetable] = useState<Timetable | null>(null);
  /** The timetable couldn't load: the lists say so rather than that it is loading. */
  const [timetableFailed, setTimetableFailed] = useState(false);
  const [feed, setFeed] = useState<TimetableFeed | null>(null);
  const [chrome, setChrome] = useState<Chrome | null>(null);
  // The train's card (#205): which train the controller shows it for, the last one (its card Departs with it), the
  // history file (undefined until the first card or picked card asks for it) and the 7 / 30 choice the page shares.
  const [cardId, setCardId] = useState<string | null>(null);
  const lastCard = useRef<string | null>(null);
  const cardByFocus = useRef(false);
  const cardEl = useRef<HTMLDivElement>(null);
  const [runs, setRuns] = useState<TrainHistoryFile | null | undefined>();
  const [span, setSpan] = useState<Span>("7");
  const [sheet, setSheet] = useState<SheetHeight>("peek");
  const [mapReady, setMapReady] = useState(false);
  const [mapFailed, setMapFailed] = useState(false);
  const [basemapFailed, setBasemapFailed] = useState(false);
  const [camera, setCamera] = useState<Camera | null>(null);
  /** No Caltrain station is inside the visible map (judged when a move ends): Area and Station are dimmed. */
  const [noStation, setNoStation] = useState(false);
  /**
   * Systems switched on with none of their lines in the visible map, on a map the rider has moved: each card offers
   * "Show it" until its system comes into view (judged when a move ends) or is switched off.
   */
  const [offScreen, setOffScreen] = useState<SystemId[]>([]);
  const [bandNow, setBandNow] = useState<Band | null>(null);
  /** The window's width when it last crossed WIDE (or hydrated), on the side the media query says: enough for paneAway. */
  const [width, setWidth] = useState<number>(WIDE);
  const wide = width >= WIDE;
  /** The desktop pane put away or not: this device's choice, read after hydration (the server's page has it open). */
  const [paneChoice, setPaneChoice] = useState<PaneChoice>("open");
  /** After hydration: the pane's button is there from then, whatever the map's state (the server's page has none). */
  const [hydrated, setHydrated] = useState(false);
  const [viewport, setViewport] = useState<Viewport | null>(null);
  const [locateSaid, setLocateSaid] = useState<string | null>(null);
  /**
   * The pane's polite word about the pick, set only when a rider picks or lets go of a train (never on a re-render or
   * a position update, nor for a pick the page opened with): "Following southbound Local 150", "Stopped following the
   * 150", or, when switching its system off let it go, that instead. `n` counts the events: the text is keyed by it, so
   * the same sentence twice (two BART trains picked in turn) replaces the node and is said again.
   */
  const [pickSaid, setPickSaidState] = useState({ text: "", n: 0 });
  const setPickSaid = useCallback((text: string) => setPickSaidState((was) => ({ text, n: was.n + 1 })), []);
  const [locating, setLocating] = useState(false);
  const [reduced, setReduced] = useState(false);
  const [network, setNetwork] = useState<PageNetwork | null>(null);
  const stationNames = useMemo(() => new Map((network?.stations ?? []).map((st) => [st.id, st.name])), [network]);
  const lines = useMemo(() => new Map((network?.lines ?? []).map((l) => [l.id, l])), [network]);
  // The page's own lines (id, name, colour) until the network file is here: Lines never fetches it.
  const pageLines = useMemo(() => new Map(Object.values(p.systemLines).flat().map((l) => [l.id, l])), [p.systemLines]);

  // Without the scenario: every system's trains from the live service's network view. A service older than it
  // (`not-found`) gives Caltrain's from the vehicles stream, over the timetable's estimates, as before.
  const net = useLive<NetworkView>(SCENARIO ? null : "network");
  const netGone = net?.status === "not-found";
  const live = useLive<VehiclesView>(SCENARIO || !netGone ? null : "vehicles");
  // The page's clock: the service's (a replay's evening, or 511's real time on a device whose clock is wrong).
  const offsetRef = useRef(0);
  const pageOffset = pageOffsetMs(net, live);
  offsetRef.current = pageOffset;
  const pageClock = useCallback(() => Date.now() + offsetRef.current, []);
  const liveNow = useNow(netGone ? live : net);
  // A view more than SET_ASIDE_MINUTES behind the page's clock is set aside (#234): the map and the list draw the
  // timetable, as with no live service, and the header keeps its age. Judged at each render (the clock above
  // re-renders every 15 s), on the page's clock, so a view that ages while the tab stays open is set aside too.
  const judgedAt = net?.view || live?.view ? Date.now() + pageOffset : null;
  // The device's own copy is never drawn whatever its age, and isn't the service answering: it isn't "set aside".
  const netOld = !net?.cached && tooOld(net, judgedAt), liveOld = !live?.cached && tooOld(live, judgedAt);
  const netView = net?.view && !net.cached && !netOld ? net.view : null;
  const liveVehicles = live?.view && !live.cached && !liveOld ? live.view.vehicles : null;
  const liveRef = useRef<typeof liveVehicles>(null);
  liveRef.current = liveVehicles;
  const netRef = useRef<NetworkView | null>(null);
  netRef.current = netView;
  /** The last live update drew a network view: once it goes, with no timetable, what it drew is cleared. */
  const drewNetRef = useRef(false);
  const feedRef = useRef<TimetableFeed | null>(null);
  /** What the layers were last given, so a pick or a ready map can be passed the same list. */
  const vehiclesRef = useRef<NetworkVehicle[] | null>(null);
  const pickRef = useRef<string | null>(null);
  /** The picked train's system, as the last render resolved it: a switch that turns it off lets the train go. */
  const pickedSystemRef = useRef<SystemId | null>(null);
  /** ...and its line, as the view gives it: a chip that switches that line off lets the train go too. */
  const pickedLineRef = useRef<string | null>(null);
  /** On Lines, each line by its id, so a pick is said with its line; elsewhere undefined. */
  const linesWordsRef = useRef<((id: string) => { name: string } | undefined) | undefined>(undefined);

  const shellEl = useRef<HTMLDivElement>(null);
  const mapEl = useRef<HTMLDivElement>(null);
  const frameEl = useRef<HTMLDivElement>(null);
  const trainsEl = useRef<HTMLDivElement>(null);
  const badgeEl = useRef<HTMLSpanElement>(null);
  const paneEl = useRef<HTMLDivElement>(null);
  const paneButton = useRef<HTMLButtonElement>(null);
  /** The floating glance opened the pane: focus goes to the picked card once the pane takes focus again. */
  const toPickedRef = useRef(false);
  /**
   * The pane went away with focus inside it before its button was there: the button takes focus when it mounts, if
   * focus is still where the pane left it (nowhere, or in the pane). A rider who has moved on keeps their place.
   */
  const focusButtonRef = useRef(false);
  const paneButtonRef = useCallback((b: HTMLButtonElement | null) => {
    paneButton.current = b;
    if (!b || !focusButtonRef.current) return;
    focusButtonRef.current = false;
    const at = document.activeElement;
    if (!at || at === document.body || paneEl.current?.contains(at)) b.focus();
  }, []);
  /** Focus to the pane's button: now, or as it mounts. */
  const toPaneButton = () => {
    if (paneButton.current) paneButton.current.focus();
    else focusButtonRef.current = true;
  };
  /** A train's row in the pane focused from the keyboard shows its card beside it on the map; anything else, none. */
  const onPaneFocus = useCallback((e: FocusEvent<HTMLDivElement>) => {
    const t = e.target as HTMLElement;
    const row = t.matches(":focus-visible") ? t.closest<HTMLElement>("[data-train-row]")?.dataset.trainRow : undefined;
    if (row || cardByFocus.current) controller.current?.showCard(row ?? null);
    cardByFocus.current = Boolean(row);
  }, []);
  /**
   * The pane went away under the focus, and the browser dropped it before the island heard. A window widened past
   * 900px can be restyled (the pane hidden, the focused link blurred to the body) in a task before the frame that
   * delivers `resize` and the media query's change event, so the layout effect below finds focus already gone. A
   * focusout to nothing from an element now hidden is that drop.
   */
  const onPaneBlur = useCallback((e: FocusEvent<HTMLDivElement>) => {
    if (cardByFocus.current && !(e.relatedTarget as Element | null)?.closest?.("[data-train-row]")) controller.current?.showCard(null);
    if (e.relatedTarget || getComputedStyle(e.target as Element).visibility !== "hidden") return;
    toPaneButton();
    // toPaneButton reads only refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  /**
   * The floating glance opened the pane at its pick's card: letting that pick go returns focus to the pane's button.
   * Any other pick, or the pane put away or opened by its button, ends it.
   */
  const viaGlanceRef = useRef(false);
  /** Where focus went when a pick was let go: shown in its list once the picked card has gone from above it. */
  const revealRef = useRef<HTMLElement | null>(null);
  const controller = useRef<BayMapController | null>(null);
  const getMap = useCallback(() => controller.current?.map, []);
  const traffic = useTraffic({ getMap, ready: mapReady, liveUrl: LIVE_URL, acceptReplay: ACCEPT_REPLAY });
  // The traffic note's age is against the wall clock, not the map's (which a replay runs on its own).
  const wallNow = useNow();
  const snappedRef = useRef(snapped);
  snappedRef.current = snapped;
  const systemsRef = useRef(systems);
  systemsRef.current = systems;
  const linesOffRef = useRef(linesOff);
  linesOffRef.current = linesOff;
  const positionsRef = useRef(positions);
  positionsRef.current = positions;
  /**
   * The camera is at Bay's framing, or on its way there: from opening on Bay or tapping it until the rider moves the
   * map. While it is, switching a system re-frames Bay for the systems on.
   */
  const followBayRef = useRef(p.shortcut === "bay");
  /** A map is being made: leaving for Station and coming back mustn't make a second one in the same container. */
  const loadingRef = useRef(false);
  const unmountedRef = useRef(false);

  const measure = useCallback((): Viewport | null => {
    const m = shellEl.current?.getBoundingClientRect(), f = frameEl.current?.getBoundingClientRect();
    if (!m || !f) return null;
    return { width: m.width, height: m.height, padding: { top: f.top - m.top, right: m.right - f.right, bottom: m.bottom - f.bottom, left: f.left - m.left } };
  }, []);

  /** The address, kept in step with the view: path and ?train; replaced, so Back leaves the map. */
  const address = useCallback((path: string) => {
    const u = new URL(path, location.href);
    u.search = location.search;
    // A station's pick is Lines' own.
    if (!path.startsWith(shortcutPath("lines"))) u.searchParams.delete("stop");
    history.replaceState(history.state, "", `${u.pathname}${u.search}${u.hash}`);
  }, []);

  // After hydration: the switches and the pane's place from this device, the pick from the address, the window's width.
  useEffect(() => {
    // Here: the head's fallback (BayMapPage.astro) leaves the pane's place to the island from now on.
    document.documentElement.setAttribute(ISLAND_ATTR, "");
    setHydrated(true);
    const loaded = load(storage());
    setSystems(loaded);
    // The lines, their rule and their chips come in a chunk of their own. The saved lines are for the systems as
    // loaded here; every switch saves, so the systems saved by then say which were switched meanwhile, and those lose
    // theirs, as the rule would have done (lineSwitch.ts › loadLines).
    import("../baymap/lineParts").then((m) => {
      lineRule.current = m;
      // Always a new set, so the island renders again with the chips.
      const off = m.loadLines(storage(), p.systemLines, loaded, load(storage()));
      setLinesOff(off);
      controller.current?.setSystems(systemsRef.current, off);
    }, () => {});
    // The head already applied it before first paint; the island adopts it (and applies it if the head couldn't).
    const choice = loadPane(storage());
    setPaneChoice(choice);
    showPane(choice);
    setPick(readPick(location.search));
    if (p.shortcut === "lines") setStop(readStop(location.search));
    // The retired Line view's address opens Bay; the address stops saying Line.
    if (location.hash === "#line") address(location.pathname);
    const mq = matchMedia(`(min-width: ${WIDE}px)`);
    // Crossing 900px either way: the chips' mode, the pane button and whether the pane can be away (paneAway). The
    // side is the query's, which sees the fractional width the CSS does (browser zoom): innerWidth is rounded, and
    // at 899.5px it says 900 while the CSS has the sheet. The width is held to the query's side.
    const onWide = () => setWidth(mq.matches ? Math.max(innerWidth, WIDE) : Math.min(innerWidth, WIDE - 1));
    onWide();
    mq.addEventListener("change", onWide);
    return () => mq.removeEventListener("change", onWide);
  }, [p.shortcut]);

  /**
   * Caltrain's trains as the list and chips read them, and every system's trains to the map. From the network view:
   * its trains, with the timetable's estimates for any Caltrain train 511 doesn't place. Otherwise the vehicles
   * stream over the timetable, as M3 drew it.
   */
  function present(scheduled: MapVehicle[], at: number): MapVehicle[] {
    const f = feedRef.current;
    const view = netRef.current;
    if (view) {
      const placed = caltrainFrom(view.vehicles, f, corridor);
      const drawn = f ? withLiveVehicles(scheduled, placed, f.schedule) : placed;
      const live = new Set(placed.map((v) => v.train));
      const vehicles = [...view.vehicles, ...timetableVehicles(drawn.filter((v) => !live.has(v.train)), corridor, at)];
      vehiclesRef.current = vehicles;
      controller.current?.setVehicles(vehicles, pickRef.current);
      return drawn;
    }
    const drawn = f ? withLiveVehicles(scheduled, liveRef.current, f.schedule) : scheduled;
    vehiclesRef.current = null;
    controller.current?.setTrains(drawn);
    return drawn;
  }

  // The trains: the timetable's positions every 15 s like a polled feed, from the rider's clock (a replay's, with
  // the dev service), or the scenario's from 5:57 PM; 511's positions are laid over them as they arrive.
  useEffect(() => {
    const openedAt = performance.now();
    let stop: (() => void) | undefined;
    let cancelled = false;
    loadTimetable(p.timetableUrl)
      .then((t) => {
        if (cancelled) return;
        setTimetable(t);
        const f = timetableFeed(t.payload, openedAt, undefined, () => new Date(Date.now() + offsetRef.current));
        feedRef.current = f;
        setFeed(f);
        stop = f.subscribe((scheduled, at) => {
          setPositions(present(scheduled, at.getTime()));
          setClock(at.getTime());
        });
      })
      .catch((err) => {
        console.warn("The map's timetable could not load:", err);
        if (!cancelled) setTimetableFailed(true);
      });
    return () => {
      cancelled = true;
      stop?.();
    };
  }, [p.timetableUrl]);

  // A live update between timetable ticks: the service's newest view, and the timetable's at the service's clock.
  useEffect(() => {
    if (SCENARIO) return;
    const at = pageClock();
    if (!feed) {
      // The network view before the timetable: its Caltrain trains, as Locals until the timetable says otherwise. With
      // no timetable, a view that goes (set aside for its age, #234) takes its marks with it: nothing is left drawn.
      if (netView || drewNetRef.current) setPositions(present([], at));
      drewNetRef.current = Boolean(netView);
      return;
    }
    drewNetRef.current = Boolean(netView);
    setPositions(present(vehiclesAt(feed.schedule, feed.realtime, new Date(at)), at));
    setClock(at);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveVehicles, netView, feed, pageOffset]);

  // A pick reaches the map before the page paints: the controller places the badge's host over the new train in the
  // same frame its badge first shows. The layers learn of it just after, not at the next update.
  useLayoutEffect(() => {
    pickRef.current = pick;
    controller.current?.setPicked(pick);
    // A pick let go moved focus below the card: with the card gone, what has focus is shown in its list.
    const el = revealRef.current;
    revealRef.current = null;
    if (el?.isConnected) intoList(el, shellEl.current);
  }, [pick]);
  useEffect(() => {
    if (vehiclesRef.current) controller.current?.setVehicles(vehiclesRef.current, pick);
  }, [pick]);
  // Back on the map from the Station view: its chips and the badge are drawn anew, and placed before they paint.
  useLayoutEffect(() => {
    if (mode === "map") controller.current?.redraw();
  }, [mode]);

  const onSnap = useCallback((id: string | null) => {
    setSnapped(id);
    address(id ? shortcutPath("area", id) : "/map/");
    document.title = mapTitle(id ? "area" : "bay", id ? corridor.station(id)?.name : undefined);
    controller.current?.setCorridors(id);
  }, [address, corridor]);

  // After hydration, beside MapLibre's: the modes this page didn't ship with, so they are here before a rider switches.
  useEffect(() => {
    loadModes(p.modes).then((m) => {
      if (unmountedRef.current) return;
      setModes(m);
      setModesTried(true);
    });
    // Once: the entry's modes never change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // MapLibre, while the map is wanted (landing on Station, it waits until the rider leaves it).
  useEffect(() => {
    if (mode !== "map" || controller.current || loadingRef.current || mapFailed || !mapEl.current || !trainsEl.current || !badgeEl.current) return;
    const v = measure();
    if (!v) return;
    setViewport(v);
    loadingRef.current = true;
    const station = snappedRef.current ? corridor.station(snappedRef.current) : undefined;
    const start = station ? areaFraming(station, v, 0) : bayFraming(p.extents, systemsRef.current, v);
    const [container, trains, badge] = [mapEl.current, trainsEl.current, badgeEl.current];
    import("../baymap/chrome").then(setChrome, () => {});
    Promise.all([
      import("../baymap/controller"),
      fetch(p.networkUrl).then((r) => (r.ok ? (r.json() as Promise<PageNetwork>) : Promise.reject(new Error(`${p.networkUrl}: HTTP ${r.status}`)))),
    ])
      .then(([{ createBayMap }, network]) => {
        setNetwork(network);
        return createBayMap({
          container,
          trains,
          badge,
          tiles: new URL(p.tiles, location.href).href,
          tilesWhole: p.tilesWhole,
          glyphs: `${location.origin}/map/fonts/{fontstack}/{range}.pbf`,
          theme: currentTheme(),
          reducedMotion: reducedMotion(),
          start,
          snapped: station?.id ?? null,
          viewport: v,
          network,
          corridor,
          stations,
          interchanges,
          systems: systemsRef.current,
          onCamera: (c, byUser) => {
            // Moved by hand: switches leave the camera alone from here.
            if (byUser) followBayRef.current = false;
            setCamera(c);
            const ctl = controller.current;
            setNoStation(ctl ? !ctl.stationOnScreen() : false);
            // Following Bay, every system on is framed; otherwise each keeps its "Show it" while it is still out of view.
            setOffScreen((was) => {
              const now = ctl && !followBayRef.current ? was.filter((id) => !ctl.systemOnScreen(id)) : [];
              return now.length === was.length ? was : now;
            });
          },
          onBand: setBandNow,
          onSnap,
          onPickStation: (id) => controller.current?.showStation(id),
          onError: () => setBasemapFailed(true),
          clock: pageClock,
          onPickVehicle: (id) => onPickRef.current(pickRef.current === id ? null : id),
          card: cardEl.current ?? undefined,
          avoid: [s.topbar, s.column, s.paneButton, s.floatGlance, s.shortcuts, s.attribution, s.scale].map((c) => `.${c}`).join(),
          onCard: (id) => {
            if (id) lastCard.current = id;
            else cardByFocus.current = false;
            setCardId(id);
          },
        });
      })
      .then((c) => {
        loadingRef.current = false;
        if (unmountedRef.current) return c.destroy();
        controller.current = c;
        if (import.meta.env.PUBLIC_E2E) Object.assign(window as object, { __caltripMap: c.map, __caltripTrains: () => c.vehiclePositions() });
        // What changed while it loaded: the theme, motion, a shortcut or station tapped in the sheet.
        c.setTheme(currentTheme());
        c.setReducedMotion(reducedMotion());
        const want = snappedRef.current;
        const now = measure() ?? v;
        // The frame as it is now, if the window or the sheet moved it while the map loaded.
        if (JSON.stringify(now) !== JSON.stringify(v)) {
          c.setViewport(now);
          setViewport(now);
        }
        if (want && want !== station?.id) c.showStation(want);
        // Bay for the switches as they are now: this device's, read after the map began (or a Bay tap meanwhile).
        else if (!want && followBayRef.current) c.go(bayFraming(p.extents, systemsRef.current, now), { instant: true });
        if (vehiclesRef.current) c.setVehicles(vehiclesRef.current, pickRef.current);
        else c.setTrains(positionsRef.current);
        c.setPicked(pickRef.current);
        c.setCorridors(snappedRef.current);
        c.setSystems(systemsRef.current, linesOffRef.current);
        setMapReady(true);
      })
      .catch((err) => {
        loadingRef.current = false;
        console.warn("The live map could not start:", err);
        if (!unmountedRef.current) setMapFailed(true);
      });
    // The map is made once; later changes reach it through the controller.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, mapFailed]);

  useEffect(() => () => {
    unmountedRef.current = true;
    controller.current?.destroy();
  }, []);

  // Theme, motion and size follow the system and the window.
  useEffect(() => {
    const dark = matchMedia("(prefers-color-scheme: dark)");
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    const onTheme = () => controller.current?.setTheme(currentTheme());
    const onMotion = () => {
      setReduced(motion.matches);
      controller.current?.setReducedMotion(motion.matches);
    };
    setReduced(motion.matches);
    let timer: ReturnType<typeof setTimeout>;
    const onResize = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        const v = measure();
        if (!v) return;
        setViewport(v);
        controller.current?.setViewport(v);
      }, 150);
    };
    const themeAttr = new MutationObserver(onTheme);
    themeAttr.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    dark.addEventListener("change", onTheme);
    motion.addEventListener("change", onMotion);
    addEventListener("resize", onResize);
    return () => {
      themeAttr.disconnect();
      dark.removeEventListener("change", onTheme);
      motion.removeEventListener("change", onMotion);
      removeEventListener("resize", onResize);
      clearTimeout(timer);
    };
  }, [measure]);

  // The sheet's height moves the camera's frame on a phone.
  useEffect(() => {
    if (!controller.current) return;
    const v = measure();
    if (v) controller.current.setViewport(v);
  }, [sheet, measure]);

  /**
   * A new set of systems and lines, from a system's switch, a line's chip or "Show the usual systems", always through
   * the one rule (../baymap/lineSwitch.ts › switched): kept on the device, drawn, and at Bay framed. The picked train's
   * system or line switched off lets the train go, and the pane says so once.
   */
  const putDrawn = useCallback((d: Drawn) => {
    const next = d.systems;
    const was = pickedSystemRef.current, rule = lineRule.current;
    // Its line alone switched off (WP32) lets it go too, in the line's words. Only a chip does that, so the rule is here.
    const said = was && systemsRef.current[was] && !next[was] ? vehicleWords(was).off : rule?.letGo(was, pickedLineRef.current, linesOffRef.current, d, SYSTEM_NAME, p.systemLines);
    setSystems(next);
    setLinesOff(d.off);
    save(storage(), next);
    rule?.saveLines(storage(), d.off);
    const c = controller.current;
    c?.setSystems(next, d.off);
    if (said) {
      // This sentence, not "Stopped following": the two updates land together, so the region changes once.
      onPickRef.current(null);
      setPickSaid(said);
    }
    // At Bay, Bay follows the switches: a Glide to the new framing (it fits systems, not lines). Once the rider has
    // moved the map, it stays put, and a system switched on with nothing of it in view offers the way there on its card.
    // The rule keeps the systems as they were when a press changes none of them (a chip's, mostly): no new framing.
    const v = next !== systemsRef.current && followBayRef.current && !snappedRef.current ? measure() : null;
    if (c && v) c.go(bayFraming(p.extents, next, v));
    const away = c && !v ? newlyOffScreen(next, systemsRef.current, { empty: p.empty, extents: p.extents, onScreen: (id) => c.systemOnScreen(id) }) : [];
    setOffScreen((was) => (v ? [] : [...was.filter((id) => next[id]), ...away.filter((id) => !was.includes(id))]));
  }, [measure, p.extents, p.empty, p.systemLines, setPickSaid]);
  /** "Show it": that system's lines fitted in the visible map at the bearing it has, in one Glide. The camera stays the rider's. */
  const onShow = useCallback((id: SystemId) => {
    const c = controller.current, v = measure(), points = p.extents[id];
    if (c && v && points?.length) c.go(fit(points, v, c.camera().bearing));
  }, [measure, p.extents]);
  /** A station chosen in a system's list: to the middle of the map, close enough to see it. The map is the rider's from here. */
  const onStopAt = useCallback((at: LngLat) => {
    followBayRef.current = false;
    controller.current?.showPlace(at, 14);
  }, []);
  /**
   * Every switch, through the one rule. "Show the usual systems" is the defaults with every line. Before the rule has
   * come no line is off and no chip is there, so a system's switch is the plain change.
   */
  const onSwitch = useCallback((id: string, on: boolean) => {
    const was = { systems: systemsRef.current, off: linesOffRef.current }, rule = lineRule.current;
    // Without the rule only a system's switch can be pressed: a chip comes with it.
    putDrawn(rule ? rule.switched(was, { id, on }, p.systemLines) : { systems: { ...was.systems, [id]: on }, off: was.off });
  }, [putDrawn, p.systemLines]);
  const onUsual = useCallback(() => putDrawn({ systems: defaults(), off: NO_LINES }), [putDrawn]);

  /**
   * The Systems button: the sheet to half, its system switches' heading at the top of the sheet's list, and focus
   * there. Focus moves before the sheet's height does, so the sheet's own rule (focus below the fold at half opens it
   * fully) never takes the heading for something below the fold.
   */
  const toSystems = useCallback(() => {
    const h = document.getElementById(snappedRef.current ? SYSTEMS_HEADING.area : SYSTEMS_HEADING.bay);
    if (h) {
      toTopOfList(h, shellEl.current);
      h.focus({ preventScroll: true });
    }
    setSheet("half");
  }, []);

  const onPick = useCallback((id: string | null) => {
    // "Stop following": its card goes, with focus in it. Focus goes to the pane's button if the floating glance opened
    // the pane at this pick; otherwise to the train's row in the pane's list, or else to the heading of the section
    // the card's place goes to (`data-after-pick`: Caltrain trains now on the Bay, Caltrain from here in an Area).
    const was = pickRef.current;
    if (id === null && document.activeElement?.closest(`[aria-label="${PICKED_LABEL}"]`)) {
      const pane = paneEl.current;
      const row = was ? pane?.querySelector<HTMLElement>(`[data-train-row="${CSS.escape(was)}"]`) : null;
      const to = viaGlanceRef.current && paneButton.current ? paneButton.current : (row ?? pane?.querySelector<HTMLElement>("[data-after-pick]"));
      if (to) {
        to.focus({ preventScroll: true });
        if (to !== paneButton.current) revealRef.current = to;
      }
    }
    viaGlanceRef.current = false;
    // Said once, for this pick or this letting go: the train as the page has it now.
    const which = id ?? pickRef.current;
    if (which) setPickSaid(pickWords(id === null ? "stop" : "pick", resolvePick(which, positionsRef.current, netRef.current?.vehicles), linesWordsRef.current));
    setPick(id);
    // A train picked lets a station go (Lines, WP31): one pick at a time.
    if (id) setStop(null);
    history.replaceState(history.state, "", withPick(new URL(location.href), id));
  }, [setPickSaid]);
  const onPickRef = useRef(onPick);
  onPickRef.current = onPick;
  /** A station picked on Lines, or let go (`name` is said once when it is picked). A station picked lets a train go. */
  const onStop = useCallback((id: string | null, name?: string) => {
    if (id) setPick(null);
    setStop(id);
    if (id && name) setPickSaid(`Picked ${name}. Its card is at the top of the panel.`);
    history.replaceState(history.state, "", withStop(new URL(location.href), id));
  }, [setPickSaid]);

  /**
   * The pane put away or brought back (desktop only): the choice kept on this device and on the document element,
   * whose CSS moves the pane, the column, the shortcuts and the attribution and gives the frame its new insets at once.
   * The camera follows in one Glide: at Bay's framing it re-frames Bay for the new width; anywhere else the place in
   * the middle of the visible map stays there.
   */
  const putPane = useCallback((next: PaneChoice) => {
    setPaneChoice(next);
    savePane(storage(), next);
    showPane(next);
    viaGlanceRef.current = false;
    const c = controller.current, v = measure();
    if (!c || !v) return;
    setViewport(v);
    if (followBayRef.current && !snappedRef.current) c.go(bayFraming(p.extents, systemsRef.current, v), { viewport: v });
    else c.repad(v);
  }, [measure, p.extents]);

  /** Put away: the rider's choice, from 900px, on the map and on Lines (the Station view's sheet and a map that failed stay). */
  const paneGoes = mode === "lines" || (mode === "map" && !mapFailed);
  const away = paneGoes && paneAway(paneChoice, width);
  const paneName = away ? "Show panel" : "Hide panel";
  // The Systems button's count; from 900px the pane's own button carries it while the pane is away (open, the cards say it).
  const sysLabel = systemsLabel(systems);
  const paneCount = away ? sysLabel.count : null;

  // Away, the pane is inert as well as off screen. Set imperatively: React 18 and 19 treat the `inert` prop
  // differently (the kit's Sheet does the same). Gone with focus inside it (the window widened past 900px while the
  // sheet had focus), focus goes to the pane's button, or to it as it mounts. A layout effect, so focus is read before
  // the browser drops it from the hidden pane when the island hears first; onPaneBlur has the other order. Brought
  // back by the floating glance, focus goes to the picked card.
  useLayoutEffect(() => {
    const el = paneEl.current;
    if (away && el?.contains(document.activeElement)) toPaneButton();
    else if (!away) focusButtonRef.current = false;
    el?.toggleAttribute("inert", away);
    if (away || !toPickedRef.current) return;
    toPickedRef.current = false;
    const card = el?.querySelector<HTMLElement>(`[aria-label="${PICKED_LABEL}"]`);
    // No card (the pane's mode hasn't loaded): the glance that had focus is gone, so focus goes to the pane's button.
    if (!card) return void paneButton.current?.focus();
    toTopOfList(card, el);
    card.focus({ preventScroll: true });
  }, [away]);

  /**
   * A shortcut: a framing, never a filter. Station is the schematic and Lines the diagram, each in place of the map
   * (which stays where it was, hidden, or isn't fetched until a rider leaves them); the others move the camera in place.
   */
  const goTo = useCallback((to: Shortcut, id?: string) => {
    const c = controller.current;
    if (to !== "bay") followBayRef.current = false;
    if (to !== "lines") setStop(null);
    if (to === "lines") {
      // The Bay's pane: nothing snapped.
      setMode("lines");
      setSnapped(null);
      c?.setCorridors(null);
      address(shortcutPath("lines"));
      document.title = mapTitle("lines");
      return;
    }
    if (to === "station") {
      const sid = id ?? snappedRef.current ?? home;
      setMode("station");
      setStationOf(sid);
      address(shortcutPath("station", sid));
      document.title = mapTitle("station", corridor.station(sid)?.name);
      return;
    }
    setMode("map");
    if (to === "area") {
      const sid = id ?? home;
      if (c) c.showStation(sid);
      else onSnap(sid);
      return;
    }
    setSnapped(null);
    c?.setCorridors(null);
    address(shortcutPath(to));
    document.title = mapTitle(to);
    const v = measure();
    followBayRef.current = true;
    setOffScreen([]);
    if (c && v) c.go(bayFraming(p.extents, systemsRef.current, v));
  }, [address, corridor, home, measure, onSnap, p.extents]);

  /**
   * Links to /map/… in the shortcuts and the sheet move the map in place on a plain click; anything else follows them,
   * as does a link marked `data-load` (a mode that couldn't load here: its own page has it).
   */
  const onMapLink = useCallback((e: MouseEvent) => {
    const a = (e.target as Element).closest("a");
    // A dimmed shortcut goes nowhere: the kit's own click guard has it.
    if (!a || a.hasAttribute("data-load") || a.getAttribute("aria-disabled") === "true" || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    // The attribute, not `a.href`: a Caltrain stop's link on the Lines diagram is an SVG <a>, whose href isn't a string.
    const url = new URL(a.getAttribute("href") ?? "", location.href);
    if (url.origin !== location.origin || !/^\/map(\/|$)/.test(url.pathname) || url.pathname.endsWith(".json")) return;
    const to = parsePath(url.pathname);
    if (to.station && !corridor.station(to.station)) return;
    e.preventDefault();
    goTo(to.shortcut, to.station);
  }, [corridor, goTo]);

  // `locate` comes with the chrome (loaded beside the controller, so already here once the button shows): the click
  // asks for the position at once. Only if the chrome failed to load is it fetched first.
  const onLocate = useCallback(() => {
    setLocating(true);
    setLocateSaid(null);
    (chrome ? chrome.locate() : import("../baymap/chrome").then((c) => c.locate()))
      .then(({ lat, lon }) => controller.current?.centerOn([lon, lat], 13))
      .catch((err: LocateError) => setLocateSaid(LOCATE_SAID[err] ?? LOCATE_SAID.unavailable))
      .finally(() => setLocating(false));
  }, [chrome]);

  // ── What the page shows ──────────────────────────────────────────────────────────────────────────────────────────

  const now = clock ?? (liveNow ? liveNow.getTime() : 0);
  // Before anything could have it, a pick is nothing yet rather than missing: a Caltrain number before the timetable,
  // another system's train before the network view (unless the service has none to give).
  const waiting = pick ? (/^\d+$/.test(pick) ? !feed && !first.vehicles.length && !netView : !netView && !netGone && !SCENARIO) : false;
  const picked: Picked = waiting ? { kind: "none" } : resolvePick(pick, positions, netView?.vehicles);
  const pickedTrain = picked.kind === "train" ? picked.train.train : null;
  // The picked train's badge, over a train that is drawn: resolved, and its system on. Once it isn't, the last one
  // Departs where its train was (the controller keeps its host there).
  const badgeOf = picked.kind === "train" ? { id: String(picked.train.train), system: "caltrain" as SystemId, service: chipService(picked.train.service), line: "caltrain" }
    : picked.kind === "other" ? { id: picked.vehicle.id, system: picked.vehicle.system, service: undefined, line: picked.vehicle.line }
    : null;
  const badgeOn = Boolean(badgeOf && systems[badgeOf.system] && !linesOff.has(badgeOf.line));
  // A pick that isn't drawn (not here yet, or gone from the view) still belongs to the system its id names.
  pickedSystemRef.current = badgeOf?.system ?? (pick ? systemOfPick(pick) : null);
  pickedLineRef.current = badgeOf?.line ?? null;
  const lastBadge = useRef(badgeOf);
  if (badgeOn) lastBadge.current = badgeOf;
  // While its system is the only one on, the badge's ring is its line's colour, as the map draws the line then (its
  // system's where the agency publishes none). Caltrain's line is ink either way, as its badge is: no ring of it.
  const badgeLine = lastBadge.current && lastBadge.current.system !== "caltrain" && solo(systems) === lastBadge.current.system
    ? lines.get(lastBadge.current.line)
    : undefined;
  const trip = useLive<TripView>(SCENARIO || pickedTrain === null ? null : pickedTrain);
  // The history file, the first time a train's card or a Caltrain pick's card shows; then each train's label says it.
  const wantHistory = cardId !== null || pickedTrain !== null;
  useEffect(() => {
    if (wantHistory && chrome) chrome.loadHistory(LIVE_URL, ACCEPT_REPLAY).then(setRuns);
  }, [wantHistory, chrome]);
  // Set as the page renders, before the trains' buttons do, so their labels have it in this same render.
  sayHistory(chrome && runs ? (n) => chrome.timelinessSaid(chrome.timeliness(runs, n, span, chrome.pacificDate(now)), span) : null);
  // The card drawn: placed beside its train before it paints.
  useLayoutEffect(() => {
    controller.current?.redraw();
  }, [cardId]);
  const timeliness = chrome && pickedTrain !== null ? <chrome.Timeliness train={pickedTrain} file={runs} span={span} onSpan={setSpan} now={now} /> : undefined;
  const { bay: bayMode, lines: linesMode, area: areaMode, station: stationMode } = modes;
  // The glance and next stop both the Bay and the Area need: from whichever of the two has arrived (Station shows neither).
  const pane = (bayMode ?? areaMode)?.pane;
  const next = picked.kind === "train" && pane ? pane.nextStopOf(picked.train, timetable, trip?.view ?? null, corridor, SCENARIO) : null;
  const b: Band = bandNow ?? (camera ? band(camera.zoom) : p.shortcut === "area" ? "near" : "far");
  // Bay is selected while the camera follows it (including the Glide after a switch), otherwise wherever it sits.
  const selected: Shortcut | null = mode !== "map" ? mode
    : !snapped && followBayRef.current ? "bay"
    : camera && viewport ? shortcutAt(camera, stations, viewport, snapped, bayFraming(p.extents, systems, viewport))
    : p.shortcut === "area" ? "area" : null;
  const sid = mode === "station" ? stationOf : snapped ?? (camera ? nearest(stations, camera.center) : (p.stationId ?? home));
  const order: Shortcut[] = ["bay", "lines", "area", "station"];
  // Area and Station go to the station nearest the middle: with none on screen they say so and do nothing. Bay always goes.
  const dimmed = mapReady && mode === "map" && noStation;
  // The first paint frames what Bay frames: the same points, so the map lands where the preview's lines already were.
  const bayFrame = useMemo(() => bayPoints(p.extents, systems), [p.extents, systems]);
  const snappedStation = snapped ? corridor.station(snapped) : undefined;
  // The connecting systems' next departures, while a station that has any is the Area.
  const connecting = snappedStation ? (interchanges[snappedStation.id] ?? []) : [];
  const conn = useLive<ConnectionsView>(SCENARIO || !snappedStation || !connecting.length ? null : `connections:${snappedStation.id}`);
  const connView = conn?.view && !conn.cached && conn.view.station === snappedStation?.id ? conn.view : null;
  // A mode not here yet has its title alone; its own header follows it. The Bay's keeps its line's box meanwhile (what
  // the Bay's header says before the timetable, and nothing once the timetable is here, so it never says it is loading
  // for ever), so on Lines, whose pane is the Bay's and arrives after hydration, the sheet's head doesn't grow when it does.
  const header = snappedStation
    ? (areaMode ? areaMode.areaHeader(snappedStation, interchanges[snappedStation.id] ?? []) : { title: snappedStation.name, meta: null })
    : (bayMode ? bayMode.bayHeader(clock, timetableFailed) : { title: BAY_TITLE, meta: clock === null ? untilTimetable("Train positions", timetableFailed) : " " });
  // Until the timetable is here (or once it has failed), a list with no trains says that, not that none are running.
  const timetableWait: TimetableWait | undefined = timetable ? undefined : timetableFailed ? "failed" : "loading";
  // What the page has heard on the network stream (on the server too: waiting): until it has answered, no card says a
  // system has no live data (#240). Once it has, or has said the topic doesn't exist, a system without a row has none.
  const netHeard = heardFrom(net, { now: judgedAt });
  // Caltrain's positions come from the vehicles stream with a service older than the network view.
  const positionsHeard = heardFrom(netGone ? live : net, { now: judgedAt });
  const placedLive = positions.filter((v) => v.provenance !== "schedule").length;
  const shown = netView ? net : live;
  // A view set aside (#234) draws nothing, but the header still says how old the last report is, as stale.
  const setAside = netGone ? liveOld : netOld;
  const age = ageSeconds(setAside ? (netGone ? live : net) : shown, liveNow);
  const stationName = (id: string) => stationNames.get(id) ?? diagramNames?.get(id) ?? corridor.station(id)?.name;
  const feedOf = (id: SystemId) => netView?.systems.find((x) => x.system === id)?.feed ?? "511";
  const lineOf = (id: string): SystemLine | undefined => lines.get(id) ?? pageLines.get(id);
  // On Lines, where a line is chosen by name, a pick is said with its line (WP31, board 29).
  linesWordsRef.current = mode === "lines" ? lineOf : undefined;
  const note = SCENARIO
    ? { source: positions.some((v) => v.provenance === "illustrative") ? ("illustrative" as const) : ("schedule" as const), detail: "Train positions are estimated from the published timetable, replayed from 5:57 PM on Thursday, Oct 22. Delays and boarding come from the illustrative fixture." }
    : undefined;
  const scale = camera && mode === "map" ? (() => {
    const target = metersPerPixel(camera.center[1], camera.zoom) * 90;
    const meters = [100, 200, 500, 1000, 2000, 5000, 10_000, 20_000].reduce((a, m) => (m <= target ? m : a), 100);
    return { meters, pixels: Math.round(meters / metersPerPixel(camera.center[1], camera.zoom)) };
  })() : null;
  const foot = "Caltrip is unofficial and not affiliated with Caltrain.";
  // Lines' picks, trains and words (WP31), once hydrated: the server's page draws neither.
  const linesLive: LinesLive | undefined = mode === "lines" && hydrated ? {
    pick,
    stop,
    onPick,
    onStop,
    onNames: setDiagramNames,
    // With no network view (the vehicles stream, or no live service), Caltrain's trains as the timetable and 511 place them.
    vehicles: vehiclesRef.current ?? (positionsHeard === "waiting" ? null : timetableVehicles(positions, corridor, now)),
    caltrain: positions,
    clock: pageClock,
    now,
    heard: netGone || SCENARIO ? positionsHeard : netHeard,
    status: netView?.systems,
    sheet,
    onSheet: setSheet,
    wide,
    reduced,
    stations,
    interchanges,
    corridor,
    words: { otherTrainParts, netMarkState, systemName: SYSTEM_NAME, stationName, lineOf, feedOf },
  } : undefined;
  const board = snappedStation ? areaBoard(timetable, clock, snappedStation.id, first, p.stationId) : null;
  const platforms = corridor.station(stationOf) ?? stations[0];
  // The sheet's glance, and the same glance floating beside the desktop's column, where it opens the panel.
  const glance = (surface?: "panel") => pane ? (
    <pane.Glance
      surface={surface}
      picked={picked}
      corridor={corridor}
      now={now}
      trains={positions.length}
      caltrainOn={systems.caltrain}
      clock={clock}
      station={snappedStation}
      next={next}
      stationName={stationName}
      departure={board === null ? undefined : (board.find((d) => d.status !== "departed") ?? null)}
      feedOf={feedOf}
      lineOf={lineOf}
      failed={timetableFailed}
    />
  ) : null;

  return (
    <div
      ref={shellEl}
      className={cx(s.shell, mode === "station" && s.stationMode, mode === "lines" && s.linesMode, mapReady && s.ready, mapFailed && mode !== "lines" && s.failed)}
      style={PANE_TIMES}
      data-sheet={sheet}
      data-band={b}
      data-shortcut={selected ?? ""}
      data-zoom={camera ? camera.zoom.toFixed(1) : ""}
      data-bearing={camera ? String(Math.round(camera.bearing)) : ""}
      data-snapped={snapped ?? ""}
    >
      <div ref={frameEl} className={s.frame} aria-hidden="true">
        {mode === "map" ? (
          snapped && !mapReady ? (
            <Preview corridor={corridor} lines={p.preview} bearing={0} trains={positions} focus={snapped} className={cx(s.preview, mapReady && s.previewHidden)} />
          ) : (
            <>
              <Preview corridor={corridor} lines={p.preview} frame={bayFrame} bearing={startBearing({ width: 390, height: 844 })} trains={positions} className={cx(s.preview, s.previewPortrait, mapReady && s.previewHidden)} />
              <Preview corridor={corridor} lines={p.preview} frame={bayFrame} bearing={0} trains={positions} className={cx(s.preview, s.previewLandscape, mapReady && s.previewHidden)} />
            </>
          )
        ) : null}
      </div>
      <div ref={mapEl} className={s.map} />
      <div ref={trainsEl} className={s.trainMarks} aria-hidden="true">
        {mapReady && mode === "map" && systems.caltrain
          ? positions.map((v) => {
              const isPicked = v.train === pickedTrain;
              return (
                <button
                  key={v.train}
                  type="button"
                  tabIndex={-1}
                  data-train={v.train}
                  data-state={markState(v, now)}
                  data-picked={isPicked ? "" : undefined}
                  data-mode={chipMode(b, wide, isPicked)}
                  data-service={chipService(v.service)}
                  data-direction={v.direction}
                  className={s.train}
                  aria-label={trainSaid(corridor, v, now)}
                  onClick={() => onPick(isPicked ? null : String(v.train))}
                >
                  <span className={s.trainDot} />
                  <span className={s.trainLabel}><TrainChip number={v.train} service={chipService(v.service)} size="sm" /></span>
                </button>
              );
            })
          : null}
        {/* The card for the train under the pointer (or its focused row): the controller moves this host beside it. */}
        <div ref={cardEl} className={s.cardHost}>
          {chrome && pane && mapReady && mode === "map" && lastCard.current ? (
            <chrome.TrainCard
              open={cardId !== null}
              reduced={reduced}
              caltrain={/^\d+$/.test(lastCard.current) ? positions.find((v) => String(v.train) === lastCard.current) : undefined}
              net={netView?.vehicles.find((v) => v.id === lastCard.current)}
              corridor={corridor}
              timetable={timetable}
              now={now}
              parts={{ ...CARD_PARTS, Kind: pane.KindTile, TrainMark: pane.TrainMark, timetableNext: (v) => pane.nextStopOf(v, timetable, null, corridor, SCENARIO) }}
              stationName={stationName}
              lineOf={lineOf}
              feedOf={feedOf}
              file={runs}
              span={span}
              onSpan={setSpan}
            />
          ) : null}
        </div>
        {/* The picked train's badge, one for any system: the controller moves this host; the badge loads with it. */}
        <span ref={badgeEl} className={s.badgeHost}>
          {chrome && mapReady && mode === "map" && lastBadge.current ? (
            <chrome.Badge key={lastBadge.current.id} system={lastBadge.current.system} service={lastBadge.current.service} lineColor={badgeLine ? swatchColor(badgeLine.system, badgeLine.color) : undefined} reduced={reduced} open={badgeOn} />
          ) : null}
        </span>
      </div>

      {/* The map's own header: back to Caltrip, the page's title and the real-time layer's age. */}
      <header className={s.topbar}>
        <a className={s.back} href="/" aria-label="Caltrip home">
          <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M19 12H5M11 6l-6 6 6 6" /></svg>
        </a>
        <div className={s.title}>
          <h1 className={cx(s.titleText, "ct-text-heading")}>Live map</h1>
          {SCENARIO && first.now && clock !== null
            ? <LiveDot className={s.age} ageSeconds={Math.round((p.liveAgeSeconds ?? 0) + (clock - Date.parse(first.now)) / 1000)} />
            : (placedLive || setAside) && age !== null ? <LiveDot className={s.age} ageSeconds={age} stale={setAside || Boolean(shown?.stale)} /> : null}
        </div>
        {/* A phone's one way to the switches from the map: the sheet at half, focus on its system switches' heading. */}
        {mode !== "station" ? (
          <button type="button" className={cx(s.systemsButton, "ct-js-only")} data-systems-button="" aria-label={sysLabel.label} onClick={toSystems}>
            <Icon name="layers" size={20} />
            {/* With a count, a header too narrow for the whole of it shows the count alone (BayMap.module.css). */}
            {sysLabel.count ? <><span className={s.sysWord}>{sysLabel.text} </span><span className={s.count}><span className={s.sysWord}>· </span>{sysLabel.count}</span></> : sysLabel.text}
          </button>
        ) : null}
      </header>
      {mapFailed && mode === "map" ? <p className={cx(s.failNote, "ct-text-small")} role="status">{MAP_FAILED}</p> : null}

      {/* Lines: the diagram's region and its zoom column, in place of the map (baymap/lines/lines.tsx). */}
      {mode === "lines" ? (
        linesMode ? <linesMode.LinesView diagramUrl={p.diagramUrl} systems={systems} off={linesOff} usual={isUsual(systems, linesOff)} reduced={reduced} onLink={onMapLink} live={linesLive}>{p.children}</linesMode.LinesView>
          : <div className={s.linesWait}><ModeMissing failed={modesTried} what="The Lines diagram" href={shortcutPath("lines")} page="Open Lines" /></div>
      ) : null}

      {/* The controls column: what gestures do, as buttons. */}
      {mapReady && mode === "map" ? (
        <div className={s.column}>
          {chrome && camera ? <chrome.Compass className={s.compass} bearing={camera.bearing} onReset={() => viewport && controller.current?.resetBearing(startBearing(viewport))} /> : null}
          <button type="button" className={s.control} aria-label="Show where I am" onClick={onLocate} disabled={locating}>
            <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><circle cx="12" cy="12" r="7" /><circle cx="12" cy="12" r="2.5" className={s.fill} /><path d="M12 2v3M12 19v3M2 12h3M19 12h3" /></svg>
          </button>
          <nav className={s.zoomNav} aria-label="Map zoom">
            <button type="button" className={s.control} aria-label="Zoom in" onClick={() => controller.current?.zoomBy(1)}>
              <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
            </button>
            <button type="button" className={s.control} aria-label="Zoom out" onClick={() => controller.current?.zoomBy(-1)}>
              <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M5 12h14" /></svg>
            </button>
          </nav>
        </div>
      ) : null}

      {mode === "station" ? (
        stationMode ? (
          <stationMode.StationView
            station={platforms}
            corridor={corridor}
            first={first}
            notices={p.notices[stationOf] ?? []}
            timetableUrl={p.timetableUrl}
            trains={positions}
            sheet={{ height: sheet, onHeightChange: setSheet, className: s.sheet }}
            planClassName={s.planBox}
            foot={foot}
          />
        ) : (
          <Sheet open persistent title={`${platforms.name} platforms`} height={sheet} onHeightChange={setSheet} side="auto" position="absolute" className={s.sheet}>
            <ModeMissing failed={modesTried} what={`${platforms.name}'s platforms`} href={shortcutPath("station", platforms.id)} page={`Open ${platforms.name} platforms`} />
          </Sheet>
        )
      ) : null}

      {/* The bottom of the map, from the top down: notes, then the scale and attribution, then the shortcuts. */}
      {locateSaid ? <p className={cx(s.floating, s.note, "ct-text-small")} role="status">{locateSaid}</p> : basemapFailed && mode === "map" ? (
        <p className={cx(s.floating, s.note, "ct-text-small")} role="status">The background map couldn't load here. The lines, stations and trains still show.</p>
      ) : null}
      {chrome && scale ? <chrome.ScaleBar className={cx(s.floating, s.scale)} meters={scale.meters} pixels={scale.pixels} /> : null}
      {mode === "map" ? (
        <p className={cx(s.floating, s.attribution)}>
          <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a>
          {traffic.attribution ? <> · Traffic {traffic.attribution}</> : null}
        </p>
      ) : null}
      <div className={cx(s.floating, s.shortcuts)} onClickCapture={onMapLink}>
        <SegmentedControl label="Map views" active={selected ? order.indexOf(selected) : -1} items={order.map((x) => ({ label: x[0].toUpperCase() + x.slice(1), href: shortcutPath(x, sid), ...(dimmed && (x === "area" || x === "station") && { disabled: true, describedBy: "map-no-station" }) }))} />
        {/* The dimmed links' description, shown above them while one is hovered, pressed or has keyboard focus (BayMap.module.css). */}
        {dimmed ? <span id="map-no-station" className={cx("ct-sr", s.noStation)}>No Caltrain station near the middle of the map.</span> : null}
      </div>

      {/* Put away with a train picked: its glance floats beside the column, and opens the pane at the train's card. */}
      {away && mapReady && picked.kind !== "none" ? (
        <button type="button" className={s.floatGlance} data-floating-glance="" aria-expanded={false} aria-controls="map-pane" onClick={() => { toPickedRef.current = true; putPane("open"); viaGlanceRef.current = true; }}>
          {glance("panel")}
          <span className="ct-sr">. Show the panel.</span>
        </button>
      ) : null}
      {/* The pane's own button, drawn on top of the controls column but just before the pane in the tab order. Its
          name shows beside it after a rest (CSS), so the tip is only a picture of the name. There from hydration, so a
          pane put away can come back while the map loads; not where the pane can't go away (a map that failed). */}
      {hydrated && paneGoes && wide ? (
        <button ref={paneButtonRef} type="button" className={cx(s.control, s.paneButton)} aria-expanded={!away} aria-controls="map-pane" aria-label={paneCount ? `${paneName}. ${sysLabel.label}` : paneName} onClick={() => putPane(away ? "open" : "away")}>
          <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><rect x="3.5" y="5" width="17" height="14" rx="2.5" /><path d="M14.5 5v14" /><path className={s.chevron} d="M7.5 9.5 10 12l-2.5 2.5" /></svg>
          <span className={s.tip} aria-hidden="true" data-tip="">{paneName}{paneCount ? <> · {sysLabel.text} <span className={s.count}>· {paneCount}</span></> : null}</span>
        </button>
      ) : null}
      {/* The pane's polite word about the pick, in the page from the first render so a change is announced. Outside the
          pane, which is inert while away, and a train can still be picked or let go on the map then. */}
      <p className="ct-sr" role="status" data-pick-said=""><span key={pickSaid.n}>{pickSaid.text}</span></p>
      {mode !== "station" ? (
        <div ref={paneEl} id="map-pane" onClickCapture={onMapLink} onFocus={onPaneFocus} onBlur={onPaneBlur} onKeyDown={(e) => e.key === "Escape" && cardByFocus.current && controller.current?.showCard(null)}>
          {/* On Lines the pane's glance arrives with the Bay mode: till then the Lines mode's stands in. */}
          <Sheet open persistent title={header.title} subtitle={header.meta} height={sheet} onHeightChange={setSheet} glance={glance() ?? (mode === "lines" && linesMode && <linesMode.LinesGlance clock={clock} failed={timetableFailed} />)} side="auto" position="absolute" className={s.sheet}>
            {snappedStation ? (
              areaMode ? <areaMode.AreaSheet
                station={snappedStation}
                systems={interchanges[snappedStation.id] ?? []}
                operators={p.operators}
                trains={systems.caltrain ? positions : []}
                caltrainOn={systems.caltrain}
                timetable={timetableWait}
                picked={picked}
                onPick={onPick}
                board={board}
                connections={cardsFor(snappedStation.id, p.connections)}
                notices={p.notices[snappedStation.id] ?? []}
                corridor={corridor}
                now={now}
                next={next}
                timeliness={timeliness}
                reduced={reduced}
                stationName={stationName}
                feedOf={feedOf}
                lineOf={lineOf}
                live={connecting.length ? { view: connView, status: SCENARIO ? "fallback" : (conn?.status ?? "connecting"), now: liveNow ? pageClock() : now, expected: connecting } : undefined}
                systemsOn={systems}
                empty={p.empty}
                onSystem={onSwitch}
                onUsual={onUsual}
              /> : <ModeMissing failed={modesTried} what={`${snappedStation.name}'s trains and connections`} href={shortcutPath("area", snappedStation.id)} page={`Open ${snappedStation.name} on the map`} />
            ) : (
              bayMode ? <bayMode.BaySheet
                systems={systems}
                onSystem={onSwitch}
                onUsual={onUsual}
                offScreen={mode === "map" ? offScreen : []}
                onShow={onShow}
                empty={p.empty}
                lines={p.systemLines}
                lineSwitch={{ off: linesOff, card: lineRule.current?.lineCards(linesOff, onSwitch, netView?.vehicles) }}
                trains={positions}
                picked={picked}
                onPick={onPick}
                stations={stations}
                interchanges={interchanges}
                corridor={corridor}
                now={now}
                source={shown?.source}
                note={note}
                next={next}
                timeliness={timeliness}
                status={netView?.systems}
                everySeconds={netView?.everySeconds}
                reduced={reduced}
                stationName={stationName}
                lineOf={lineOf}
                traffic={<TrafficRow state={traffic.state} on={traffic.on} onChange={traffic.setOn} now={wallNow?.getTime() ?? 0} disabledNote={traffic.disabledNote} />}
                timetable={timetableWait}
                heard={netHeard}
                positionsHeard={positionsHeard}
                network={network}
                onStop={onStopAt}
                linesPane={linesMode && linesLive ? {
                  card: stop ? <linesMode.LinesPane part="card" diagramUrl={p.diagramUrl} systems={systems} off={linesOff} live={linesLive} kit={bayMode.kit} /> : undefined,
                  strip: <linesMode.LinesPane part="strip" diagramUrl={p.diagramUrl} systems={systems} off={linesOff} live={linesLive} kit={bayMode.kit} />,
                } : undefined}
              /> : <ModeMissing failed={modesTried} what="The Bay's trains and stations" href={shortcutPath("bay")} page="Open the Bay map" nojs={mode === "lines"} />
            )}
            {/* On Lines, while the Bay's pane is on its way, the footer waits (where script runs) so it doesn't move down
                when the pane arrives above it. */}
            <footer className={cx(s.sheetFoot, mode === "lines" && !bayMode && !modesTried && "ct-nojs-only")}>
              <p>Times and places: Caltrain’s published timetable and 511’s live feed, as each line says.</p>
              <p>{foot}</p>
            </footer>
          </Sheet>
        </div>
      ) : null}
    </div>
  );
}

/**
 * A mode the rider reached before its code arrived: the kit's Skeleton in its place, then the mode. If it couldn't
 * load, it says so and links to its own page, which has it in the HTML (`data-load`: the link isn't moved in place).
 */
function ModeMissing({ failed, what, href, page, nojs }: { failed: boolean; what: string; href: string; page: string; nojs?: boolean }) {
  if (failed) return <p className={s.empty} role="status">{what} couldn't load here. <a href={href} data-load="">{page}</a></p>;
  // Lines' pane is the Bay's, which arrives with script: without it, where the same lists are.
  if (!nojs) return <Skeleton variant="row" count={3} />;
  return (
    <>
      <div className="ct-js-only"><Skeleton variant="row" count={3} /></div>
      <p className={cx(s.empty, "ct-nojs-only")}>The trains and stations are listed on <a href="/map/">the Bay map</a>. {TIMETABLE}</p>
    </>
  );
}

/** The Area's Caltrain board at the clock's minute once the timetable is here; the page's own until then. */
function areaBoard(t: Timetable | null, clock: number | null, id: string, first: MapFirstPaint, pageStation?: string): MapDeparture[] | null {
  if (t && clock !== null) return boardAt(t.schedule, t.realtime, id, new Date(Math.floor(clock / 60_000) * 60_000));
  return id === pageStation ? (first.board ?? null) : null;
}
