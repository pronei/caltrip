// The live map island (/map, /map/[station], /map/[station]/platforms): one map that snaps between the Line, Area
// and Station tiers, with the sheet below it on phones and beside it on wide screens. It renders completely on the
// server from what MapPage.astro builds out of @caltrip/data (sheet, station list, the line as SVG); after hydration
// it fetches the timetable slice and runs the scenario clock, and MapLibre loads, from here only.
import type { Connection } from "@caltrip/data";
import { LiveDot, PlatformPlan, Provenance, SegmentedControl, Sheet, TrainChip } from "@caltrip/ui";
import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import type { LiveMapController, MapView } from "../map/controller";
import { createCorridor, type Corridor } from "../map/corridor";
import { cx } from "../map/format";
import { distance } from "../map/geo";
import { LinePreview } from "../map/LinePreview";
import s from "../map/LiveMap.module.css";
import { chipService, type LngLat, type MapDeparture, type MapFirstPaint, type MapStation, type MapVehicle } from "../map/model";
import { prefersReducedMotion } from "../map/motion";
import { AreaSheet, areaHeader, LineSheet, lineHeader, StationSheet, stationHeader, stationPlan } from "../map/sheets";
import { boardAt, timetableFeed, vehiclesAt, withLiveVehicles, type TimetableFeed, type TimetablePayload } from "../map/timetable";
import type { VehiclesView } from "@caltrip/data/live/browser";
import { ageSeconds, useLive, useNow } from "../lib/live";
import { SCENARIO } from "../lib/mode";
import type { Theme } from "../map/style";
import { parseTierPath, PORTRAIT_BEARING, scaleBar, TIER_LABEL, TIERS, tierPath, type Camera, type Padding, type Tier } from "../map/tiers";

type SheetHeight = "peek" | "half";
/** The Compass and ScaleBar: drawn only once MapLibre has a camera, so they load with it (map/chrome.ts). */
type Chrome = typeof import("../map/chrome");

export type LiveMapProps = {
  tier: Tier;
  stationId?: string;
  /** The corridor tiles: PMTILES_URL when set, otherwise the committed dev fixture. */
  tiles: string;
  /** The tiles are the dev fixture: read it whole, since a host may not serve byte ranges (#57). */
  tilesWhole: boolean;
  /** The 30 stations, from @caltrip/data, with their places on the line. */
  stations: MapStation[];
  /** Scenario: its 5:57 PM, trains and the page's board, so the page is complete without JavaScript. Otherwise no moment. */
  first: MapFirstPaint;
  /** The scenario's notices per station (illustrative). */
  notices: Record<string, string[]>;
  /** Connecting services with next departures where the fixture has them (illustrative). */
  connections: Record<string, Connection[]>;
  /** The saved trip's origin: where the Area and Station tiers open when no station is named. */
  home: string;
  /** /map/timetable.json: the timetable slice the clock replays. */
  timetableUrl: string;
  /** Scenario: how old its real-time layer was at its moment (illustrative). */
  liveAgeSeconds?: number;
};

function nearestStation(corridor: Corridor, at: LngLat): string {
  let best = corridor.stations[0];
  for (const st of corridor.stations) if (distance(st.at, at) < distance(best.at, at)) best = st;
  return best.id;
}

export function mapTitle(tier: Tier, name?: string): string {
  if (tier === "line" || !name) return "Live map · Caltrip";
  return tier === "area" ? `${name} · Live map · Caltrip` : `${name} platforms · Live map · Caltrip`;
}

function currentTheme(): Theme {
  const forced = document.documentElement.dataset.theme;
  if (forced === "light" || forced === "dark") return forced;
  return matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export default function LiveMap({ tier, stationId, tiles, tilesWhole, stations, first, notices, connections, home, timetableUrl, liveAgeSeconds }: LiveMapProps) {
  const corridor = useMemo(() => createCorridor(stations), [stations]);
  const [view, setView] = useState<MapView>({ tier, stationId: stationId ?? home, northUp: false });
  const [positions, setPositions] = useState<MapVehicle[]>(first.vehicles);
  const [clock, setClock] = useState<number | null>(() => (first.now ? Date.parse(first.now) : null));
  // Without the scenario: 511's positions from the live service, over the timetable's estimates.
  const live = useLive<VehiclesView>(SCENARIO ? null : "vehicles");
  // A device's old copy of positions isn't worth drawing; a live (even stale) view is, labelled.
  const liveVehicles = live?.view && !live.cached ? live.view.vehicles : null;
  const liveRef = useRef<typeof liveVehicles>(null);
  liveRef.current = liveVehicles;
  const offsetRef = useRef(0);
  offsetRef.current = live?.offsetMs ?? 0;
  const scheduledRef = useRef<MapVehicle[]>(first.vehicles);
  const liveNow = useNow(live);
  const [feed, setFeed] = useState<TimetableFeed | null>(null);
  const [chrome, setChrome] = useState<Chrome | null>(null);
  const [sheet, setSheet] = useState<SheetHeight>("peek");
  const [mapWanted, setMapWanted] = useState(tier !== "station");
  const [mapReady, setMapReady] = useState(false);
  const [basemapFailed, setBasemapFailed] = useState(false);
  const [camera, setCamera] = useState<Camera | null>(null);
  const [openCard, setOpenCard] = useState<string | null>(null);

  const mapEl = useRef<HTMLDivElement>(null);
  const frameEl = useRef<HTMLDivElement>(null);
  const chipsEl = useRef<HTMLDivElement>(null);
  const leadersEl = useRef<SVGSVGElement>(null);
  const planEl = useRef<HTMLDivElement>(null);
  const controller = useRef<LiveMapController | null>(null);
  const viewRef = useRef(view);
  viewRef.current = view;
  const positionsRef = useRef(positions);
  positionsRef.current = positions;

  /** Moves to a tier: state, the URL (so it can be shared, reloaded and gone back from), and the title. */
  const go = useCallback((next: Tier, id?: string, push = true) => {
    const v = viewRef.current;
    const sid = id ?? v.stationId ?? home;
    if (next === v.tier && (next === "line" || sid === v.stationId)) return;
    setView({ ...v, tier: next, stationId: sid });
    if (next !== "station") setMapWanted(true);
    if (push) history.pushState({ tier: next, stationId: sid }, "", tierPath(next, sid));
    document.title = mapTitle(next, corridor.station(sid)?.name);
  }, [corridor, home]);

  const onStationTap = useCallback((id: string) => {
    const v = viewRef.current;
    if (v.tier === "line") go("area", id);
    else if (v.tier === "area") go(id === v.stationId ? "station" : "area", id);
  }, [go]);

  const onSnap = useCallback((direction: "in" | "out", at: LngLat | null) => {
    const v = viewRef.current;
    if (direction === "in") {
      if (v.tier === "line") go("area", at ? nearestStation(corridor, at) : v.stationId);
      else if (v.tier === "area") go("station", v.stationId);
    } else if (v.tier === "station") go("area", v.stationId);
    else if (v.tier === "area") go("line");
  }, [go, corridor]);

  const onTierLink = useCallback((e: MouseEvent) => {
    const a = (e.target as Element).closest("a");
    const to = a ? parseTierPath(new URL(a.href).pathname, (id) => Boolean(corridor.station(id))) : null;
    if (!to || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    go(to.tier, to.stationId);
  }, [go, corridor]);

  const measurePadding = useCallback((): Padding => {
    const m = mapEl.current?.getBoundingClientRect(), f = frameEl.current?.getBoundingClientRect();
    if (!m || !f) return { top: 0, right: 0, bottom: 0, left: 0 };
    return { top: f.top - m.top, right: m.right - f.right, bottom: m.bottom - f.bottom, left: f.left - m.left };
  }, []);

  // The vehicle feed: the timetable's positions every 15 s like a polled feed, from the rider's clock (a replay's,
  // with the dev service), or with the scenario replayed from 5:57 PM, its clock starting when the page opened.
  // 511's positions are laid over them as they arrive.
  useEffect(() => {
    const openedAt = performance.now();
    let stop: (() => void) | undefined;
    let cancelled = false;
    fetch(timetableUrl)
      .then((res) => (res.ok ? (res.json() as Promise<TimetablePayload>) : Promise.reject(new Error(`HTTP ${res.status}`))))
      .then((payload) => {
        if (cancelled) return;
        const f = timetableFeed(payload, openedAt, undefined, () => new Date(Date.now() + offsetRef.current));
        setFeed(f);
        stop = f.subscribe((p, at) => {
          scheduledRef.current = p;
          const drawn = withLiveVehicles(p, liveRef.current, f.schedule);
          setPositions(drawn);
          setClock(at.getTime());
          controller.current?.setVehicles(drawn);
        });
      })
      .catch((err) => console.warn("The map's timetable could not load:", err));
    return () => {
      cancelled = true;
      stop?.();
    };
  }, [timetableUrl]);

  // MapLibre, once a tier needs it (landing on the Station tier, it waits until the rider zooms out).
  useEffect(() => {
    if (!mapWanted || controller.current || !mapEl.current || !chipsEl.current || !leadersEl.current) return;
    let cancelled = false;
    const [container, chips, leaders] = [mapEl.current, chipsEl.current, leadersEl.current];
    import("../map/chrome").then(setChrome, () => {});
    import("../map/controller")
      .then(({ createMap }) =>
        createMap({
          container,
          corridor,
          chips,
          leaders,
          tiles: new URL(tiles, location.href).href,
          tilesWhole,
          onBasemapError: () => setBasemapFailed(true),
          glyphs: `${location.origin}/map/fonts/{fontstack}/{range}.pbf`,
          theme: currentTheme(),
          padding: measurePadding(),
          view: viewRef.current,
          reducedMotion: prefersReducedMotion(),
          onStationTap,
          onSnap,
          onCamera: setCamera,
          onReady: () => setMapReady(true),
        }),
      )
      .then((c) => {
        if (cancelled) return c.remove();
        controller.current = c;
        c.setVehicles(positionsRef.current);
      })
      .catch((err) => console.error("The live map could not start:", err));
    return () => {
      cancelled = true;
    };
  }, [mapWanted, tiles, tilesWhole, corridor, measurePadding, onSnap, onStationTap]);

  useEffect(() => () => controller.current?.remove(), []);

  // A live update between timetable ticks: redraw with 511's newest positions, and the timetable's at the service's
  // clock (a replay's evening moves the clock, so every estimate moves with it).
  useEffect(() => {
    if (!feed || SCENARIO) return;
    const at = new Date(Date.now() + offsetRef.current);
    scheduledRef.current = vehiclesAt(feed.schedule, feed.realtime, at);
    const drawn = withLiveVehicles(scheduledRef.current, liveVehicles, feed.schedule);
    setPositions(drawn);
    setClock(at.getTime());
    controller.current?.setVehicles(drawn);
  }, [liveVehicles, feed, live?.offsetMs]);

  // Tier changes after the first render snap the map.
  const firstView = useRef(true);
  useEffect(() => {
    if (firstView.current) {
      firstView.current = false;
      return;
    }
    controller.current?.setView(view);
  }, [view]);

  // Back and forward move between tiers.
  useEffect(() => {
    const onPop = () => {
      const p = parseTierPath(location.pathname, (id) => Boolean(corridor.station(id)));
      if (!p) return;
      const v = viewRef.current;
      setView({ ...v, tier: p.tier, stationId: p.stationId ?? v.stationId });
      if (p.tier !== "station") setMapWanted(true);
      document.title = mapTitle(p.tier, p.stationId ? corridor.station(p.stationId)?.name : undefined);
    };
    addEventListener("popstate", onPop);
    return () => removeEventListener("popstate", onPop);
  }, [corridor]);

  // Theme, motion and size follow the system and the window.
  useEffect(() => {
    const dark = matchMedia("(prefers-color-scheme: dark)");
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    const onTheme = () => controller.current?.setTheme(currentTheme());
    const onMotion = () => controller.current?.setReducedMotion(motion.matches);
    let timer: ReturnType<typeof setTimeout>;
    const onResize = () => {
      clearTimeout(timer);
      timer = setTimeout(() => controller.current?.setPadding(measurePadding()), 150);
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
  }, [measurePadding]);

  // The Station tier is a plan, not tiles: pinching it closed or wheeling out goes back to the Area.
  useEffect(() => {
    const el = planEl.current;
    if (!el) return;
    let start = 0;
    const onWheel = (e: WheelEvent) => {
      if (viewRef.current.tier === "station" && e.deltaY > 60 && Math.abs(e.deltaY) > Math.abs(e.deltaX)) go("area");
    };
    const onTouchStart = (e: TouchEvent) => {
      start = e.touches.length === 2 ? Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY) : 0;
    };
    const onTouchMove = (e: TouchEvent) => {
      if (!start || e.touches.length !== 2) return;
      const now = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
      if (now / start < 0.8) (start = 0), go("area");
    };
    el.addEventListener("wheel", onWheel, { passive: true });
    el.addEventListener("touchstart", onTouchStart, { passive: true });
    el.addEventListener("touchmove", onTouchMove, { passive: true });
    return () => {
      el.removeEventListener("wheel", onWheel);
      el.removeEventListener("touchstart", onTouchStart);
      el.removeEventListener("touchmove", onTouchMove);
    };
  }, [go]);

  const sid = view.stationId ?? home;
  // The board for the station in view: the page's first paint until the timetable is here, then from the clock.
  const minute = clock === null ? null : Math.floor(clock / 60_000);
  const board: MapDeparture[] | null = useMemo(() => {
    if (feed && minute !== null) return boardAt(feed.schedule, feed.realtime, sid, new Date(minute * 60_000));
    return sid === stationId && first.board ? first.board : null;
  }, [feed, sid, minute, stationId, first.board]);
  const header = view.tier === "line" ? lineHeader(positions, clock) : view.tier === "area" ? areaHeader(corridor, sid) : stationHeader(corridor, sid, clock);
  const placedLive = positions.filter((p) => p.provenance !== "schedule").length;
  const age = ageSeconds(live, liveNow);
  // What the positions are, in words: the Line sheet's provenance.
  const positionsNote = SCENARIO
    ? { source: positions.some((p) => p.provenance === "illustrative") ? ("illustrative" as const) : ("schedule" as const), detail: "Train positions are estimated from the published timetable, replayed from 5:57 PM on Thursday, Oct 22. Delays and boarding come from the illustrative fixture." }
    : placedLive && live?.source === "replay"
      ? { source: "illustrative" as const, detail: `${placedLive} of ${positions.length} positions are from a replayed 511 recording, on its clock; the rest are estimated from the published timetable.` }
      : placedLive
        ? { source: "live" as const, detail: `${placedLive} of ${positions.length} positions are from 511, which reports them every few minutes; the rest are estimated from the published timetable.` }
        : { source: "schedule" as const, detail: "Train positions are estimated from the published timetable; no live positions right now." };
  const scale = camera && view.tier !== "station" ? scaleBar(view.tier, camera) : null;
  const { illustrative: planIllustrative, ...plan } = stationPlan(corridor, sid, positions, board);

  return (
    <div className={cx(s.shell, view.tier === "station" && s.stationTier)} data-sheet={sheet}>
      <div ref={mapEl} className={cx(s.map, mapReady && s.mapReady)} aria-hidden="true" />

      <div ref={frameEl} className={s.frame} aria-hidden="true">
        {view.tier === "line" ? (
          <>
            <LinePreview corridor={corridor} className={cx(s.preview, s.previewPortrait, mapReady && s.previewHidden)} bearing={PORTRAIT_BEARING} trains={positions} />
            <LinePreview corridor={corridor} className={cx(s.preview, s.previewLandscape, mapReady && s.previewHidden)} bearing={0} trains={positions} />
          </>
        ) : view.tier === "area" ? (
          <LinePreview corridor={corridor} className={cx(s.preview, mapReady && s.previewHidden)} bearing={0} trains={positions} focus={sid} />
        ) : null}
      </div>

      <div ref={chipsEl} className={s.chips} data-snapping="false" aria-hidden="true">
        {positions.map((p) => (
          <div key={p.train} data-train={p.train} className={s.chip}>
            <TrainChip number={p.train} service={chipService(p.service)} size="sm" />
          </div>
        ))}
      </div>
      <svg ref={leadersEl} className={s.leaders} aria-hidden="true" />

      <div ref={planEl} className={s.plan} aria-hidden={view.tier !== "station" || undefined}>
        <PlatformPlan {...plan} className={s.planSvg} />
        <div className={s.planCaption}>
          <Provenance source={planIllustrative ? "illustrative" : "schedule"} detail={planIllustrative ? "The track layout, closures and tracks are fixture values, drawn schematically." : "Schematic: one track and platform per direction, as the timetable lists them."} />
        </div>
      </div>

      {/* The map's own header: back to Caltrip and the page's title. The site header isn't drawn on map pages (#83). */}
      <header className={s.topbar}>
        <a className={s.back} href="/" aria-label="Caltrip home">
          <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M19 12H5M11 6l-6 6 6 6" /></svg>
        </a>
        <div className={s.title}>
          <h1 className={cx(s.titleText, "ct-text-heading")}>Live map</h1>
          {/* The scenario's real-time layer never updates, so its age grows with the clock and it goes stale. */}
          {SCENARIO && first.now && clock !== null
            ? <LiveDot className={s.age} ageSeconds={Math.round((liveAgeSeconds ?? 0) + (clock - Date.parse(first.now)) / 1000)} />
            : placedLive && age !== null ? <LiveDot className={s.age} ageSeconds={age} stale={live!.stale} /> : null}
          <span className={cx(s.unofficial, "ct-text-small")}>Unofficial · not affiliated with Caltrain</span>
        </div>
      </header>

      {/* Chrome in reading order: the Compass top right, then the bottom of the map from the top down. */}
      {chrome && camera && view.tier === "line" ? (
        <chrome.Compass className={cx(s.floating, s.compass)} bearing={camera.bearing} onReset={() => setView((v) => ({ ...v, northUp: true }))} />
      ) : null}
      {basemapFailed && view.tier !== "station" ? (
        <p className={cx(s.floating, s.basemapNote, "ct-text-small")} role="status">
          The background map couldn't load here. The line, stations and trains still show.
        </p>
      ) : null}
      {chrome && scale ? <chrome.ScaleBar className={cx(s.floating, s.scale)} meters={scale.meters} pixels={scale.pixels} /> : null}
      {/* The Station tier is a plan, not tiles: no map data to attribute. */}
      {view.tier !== "station" ? (
        <p className={cx(s.floating, s.attribution)}>
          <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a>
        </p>
      ) : null}
      {/* The tier control, at the bottom of the map: just above the sheet on phones, bottom centre of the map beside
          the side sheet from 900px. Plain links (each tier is a page); a plain click snaps the map in place instead. */}
      <div className={cx(s.floating, s.zoom)} onClickCapture={onTierLink}>
        <SegmentedControl
          label="Map zoom"
          active={TIERS.indexOf(view.tier)}
          items={TIERS.map((t) => ({ label: TIER_LABEL[t], href: tierPath(t, sid) }))}
        />
      </div>

      {/* Over the map the sheet is part of the page and never closes (owner decision, 2026-10-29). */}
      <Sheet
        open
        persistent
        title={header.title}
        subtitle={header.meta}
        height={sheet}
        onHeightChange={setSheet}
        side="auto"
        position="absolute"
        className={s.sheet}
      >
        {view.tier === "line" ? (
          <LineSheet corridor={corridor} positions={positions} go={go} note={positionsNote} />
        ) : view.tier === "area" ? (
          <AreaSheet corridor={corridor} stationId={sid} positions={positions} connections={connections} openCard={openCard} onToggleCard={(key) => setOpenCard((k) => (k === key ? null : key))} go={go} />
        ) : (
          <StationSheet stationId={sid} board={board} notices={notices[sid] ?? []} clock={clock ?? Date.now()} go={go} />
        )}
        <p className={cx(s.sheetFoot, "ct-text-small")}>Caltrip is unofficial and not affiliated with Caltrain.</p>
      </Sheet>
    </div>
  );
}
