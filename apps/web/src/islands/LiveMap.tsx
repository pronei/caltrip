// The live map island (/map, /map/[station], /map/[station]/platforms): one map that snaps between the Line, Area
// and Station tiers, with the sheet below it on phones and beside it on wide screens. It renders completely on the
// server from fixtures (sheet, station list, the line as SVG); MapLibre loads only after hydration, from here.
import { TrainChip } from "@caltrip/ui";
import { useCallback, useEffect, useRef, useState, type MouseEvent } from "react";
import type { LiveMapController, MapView } from "../map/controller";
import { station, stations } from "../map/data";
import { positionsAt, replayFeed } from "../map/data/replay";
import { SAVED_TRIP, SCENARIO_SECONDS } from "../map/data/scenario";
import { chipService, type LngLat, type VehiclePosition } from "../map/data/types";
import { cx } from "../map/format";
import { distance } from "../map/geo";
import { LinePreview } from "../map/LinePreview";
import s from "../map/LiveMap.module.css";
import { prefersReducedMotion } from "../map/motion";
import { AreaSheet, areaHeader, LineSheet, lineHeader, StationSheet, stationHeader, stationPlan } from "../map/sheets";
import type { Theme } from "../map/style";
import { CompassStub } from "../map/stubs/CompassStub";
import { PlatformPlanStub } from "../map/stubs/PlatformPlanStub";
import { ProvenanceStub } from "../map/stubs/ProvenanceStub";
import { ScaleBarStub } from "../map/stubs/ScaleBarStub";
import { SegmentedControlStub } from "../map/stubs/SegmentedControlStub";
import { SheetStub, type SheetHeight } from "../map/stubs/SheetStub";
import { parseTierPath, PORTRAIT_BEARING, scaleBar, TIER_LABEL, TIERS, tierPath, type Camera, type Padding, type Tier } from "../map/tiers";

export type LiveMapProps = {
  tier: Tier;
  stationId?: string;
  /** The corridor tiles: PMTILES_URL when set, otherwise the committed dev fixture. */
  tiles: string;
};

export function mapTitle(tier: Tier, stationId?: string): string {
  const name = stationId ? station(stationId)?.name : undefined;
  if (tier === "line" || !name) return "Live map · Caltrip";
  return tier === "area" ? `${name} · Live map · Caltrip` : `${name} platforms · Live map · Caltrip`;
}

function nearestStation(at: LngLat): string {
  let best = stations[0];
  for (const st of stations) if (distance(st.at, at) < distance(best.at, at)) best = st;
  return best.id;
}

function currentTheme(): Theme {
  const forced = document.documentElement.dataset.theme;
  if (forced === "light" || forced === "dark") return forced;
  return matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export default function LiveMap({ tier, stationId, tiles }: LiveMapProps) {
  const [view, setView] = useState<MapView>({ tier, stationId: stationId ?? SAVED_TRIP.from, northUp: false });
  const [positions, setPositions] = useState<VehiclePosition[]>(() => positionsAt(SCENARIO_SECONDS));
  const [clock, setClock] = useState(SCENARIO_SECONDS);
  const [sheet, setSheet] = useState<SheetHeight>("peek");
  const [mapWanted, setMapWanted] = useState(tier !== "station");
  const [mapReady, setMapReady] = useState(false);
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
    const sid = id ?? v.stationId ?? SAVED_TRIP.from;
    if (next === v.tier && (next === "line" || sid === v.stationId)) return;
    setView({ ...v, tier: next, stationId: sid });
    if (next !== "station") setMapWanted(true);
    if (push) history.pushState({ tier: next, stationId: sid }, "", tierPath(next, sid));
    document.title = mapTitle(next, sid);
  }, []);

  const onStationTap = useCallback((id: string) => {
    const v = viewRef.current;
    if (v.tier === "line") go("area", id);
    else if (v.tier === "area") go(id === v.stationId ? "station" : "area", id);
  }, [go]);

  const onSnap = useCallback((direction: "in" | "out", at: LngLat | null) => {
    const v = viewRef.current;
    if (direction === "in") {
      if (v.tier === "line") go("area", at ? nearestStation(at) : v.stationId);
      else if (v.tier === "area") go("station", v.stationId);
    } else if (v.tier === "station") go("area", v.stationId);
    else if (v.tier === "area") go("line");
  }, [go]);

  const onTierLink = useCallback((e: MouseEvent) => {
    const a = (e.target as Element).closest("a");
    const to = a ? parseTierPath(new URL(a.href).pathname) : null;
    if (!to || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    go(to.tier, to.stationId);
  }, [go]);

  const measurePadding = useCallback((): Padding => {
    const m = mapEl.current?.getBoundingClientRect(), f = frameEl.current?.getBoundingClientRect();
    if (!m || !f) return { top: 0, right: 0, bottom: 0, left: 0 };
    return { top: f.top - m.top, right: m.right - f.right, bottom: m.bottom - f.bottom, left: f.left - m.left };
  }, []);

  // The vehicle feed: the timetable replay, sending positions every 15 s like a polled feed.
  useEffect(() => {
    const feed = replayFeed();
    return feed.subscribe((p, t) => {
      setPositions(p);
      setClock(t);
      controller.current?.setVehicles(p);
    });
  }, []);

  // MapLibre, once a tier needs it (landing on the Station tier, it waits until the rider zooms out).
  useEffect(() => {
    if (!mapWanted || controller.current || !mapEl.current || !chipsEl.current || !leadersEl.current) return;
    let cancelled = false;
    const [container, chips, leaders] = [mapEl.current, chipsEl.current, leadersEl.current];
    import("../map/controller")
      .then(({ createMap }) =>
        createMap({
          container,
          chips,
          leaders,
          tiles: new URL(tiles, location.href).href,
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
  }, [mapWanted, tiles, measurePadding, onSnap, onStationTap]);

  useEffect(() => () => controller.current?.remove(), []);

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
      const p = parseTierPath(location.pathname);
      if (!p) return;
      const v = viewRef.current;
      setView({ ...v, tier: p.tier, stationId: p.stationId ?? v.stationId });
      if (p.tier !== "station") setMapWanted(true);
      document.title = mapTitle(p.tier, p.stationId);
    };
    addEventListener("popstate", onPop);
    return () => removeEventListener("popstate", onPop);
  }, []);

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

  const sid = view.stationId ?? SAVED_TRIP.from;
  const header = view.tier === "line" ? lineHeader(positions, clock) : view.tier === "area" ? areaHeader(sid) : stationHeader(sid, clock);
  const scale = camera && view.tier !== "station" ? scaleBar(view.tier, camera) : null;
  const plan = stationPlan(sid, positions);

  return (
    <div className={cx(s.shell, view.tier === "station" && s.stationTier)} data-sheet={sheet}>
      <div ref={mapEl} className={cx(s.map, mapReady && s.mapReady)} aria-hidden="true" />

      <div ref={frameEl} className={s.frame} aria-hidden="true">
        {view.tier === "line" ? (
          <>
            <LinePreview className={cx(s.preview, s.previewPortrait, mapReady && s.previewHidden)} bearing={PORTRAIT_BEARING} trains={positions} />
            <LinePreview className={cx(s.preview, s.previewLandscape, mapReady && s.previewHidden)} bearing={0} trains={positions} />
          </>
        ) : view.tier === "area" ? (
          <LinePreview className={cx(s.preview, mapReady && s.previewHidden)} bearing={0} trains={positions} focus={sid} />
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
        <PlatformPlanStub {...plan} />
        <div className={s.planCaption}>
          <ProvenanceStub source={plan.tracks > 2 ? "illustrative" : "schedule"} detail={plan.tracks > 2 ? "The track layout is a fixture, drawn schematically." : "Schematic: one platform per direction, as the timetable lists them."} />
        </div>
      </div>

      <header className={s.topbar}>
        <a className={s.back} href="/" aria-label="Caltrip home">
          <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M19 12H5M11 6l-6 6 6 6" /></svg>
        </a>
        <div className={s.title}>
          <h1 className={cx(s.titleText, "ct-text-heading")}>Live map</h1>
          <span className={cx(s.unofficial, "ct-text-small")}>Unofficial · not affiliated with Caltrain</span>
        </div>
        {/* The control is plain links (each tier is a page); a plain click snaps the map in place instead. */}
        <div className={s.zoom} onClickCapture={onTierLink}>
          <SegmentedControlStub
            label="Map zoom"
            active={TIERS.indexOf(view.tier)}
            items={TIERS.map((t) => ({ label: TIER_LABEL[t], href: tierPath(t, sid) }))}
          />
        </div>
      </header>

      {scale ? <ScaleBarStub className={cx(s.floating, s.scale)} meters={scale.meters} pixels={scale.pixels} /> : null}
      {camera && view.tier === "line" ? (
        <CompassStub className={cx(s.floating, s.compass)} bearing={camera.bearing} onReset={() => setView((v) => ({ ...v, northUp: true }))} />
      ) : null}
      <p className={cx(s.floating, s.attribution)}>
        <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a>
      </p>

      <SheetStub
        labelledBy="map-sheet-title"
        height={sheet}
        onHeightChange={setSheet}
        header={
          <div className={s.sheetHead}>
            <h2 id="map-sheet-title" className={cx(s.sheetTitle, "ct-text-title")}>{header.title}</h2>
            <p className={cx(s.sheetMeta, "ct-text-small")}>{header.meta}</p>
          </div>
        }
      >
        {view.tier === "line" ? (
          <LineSheet positions={positions} go={go} />
        ) : view.tier === "area" ? (
          <AreaSheet stationId={sid} positions={positions} openCard={openCard} onToggleCard={(key) => setOpenCard((k) => (k === key ? null : key))} go={go} />
        ) : (
          <StationSheet stationId={sid} clock={clock} go={go} />
        )}
        <p className={cx(s.sheetFoot, "ct-text-small")}>Caltrip is unofficial and not affiliated with Caltrain.</p>
      </SheetStub>
    </div>
  );
}
