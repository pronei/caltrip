// The trains' layer over the Lines diagram (WP31, item 1; board 29 › Trains at Whole network, board 23 › Trains).
// Every train of a drawn line sits on its line between the two stops it is between (./trainPlace.ts): Caltrain's as the
// kit's TrainChip (sm) on the side its stations' names are not, with an arrow for its way; another system's as the
// kit's TrainMark in its line's own colour, in the state that says how its place is known; at Whole network a 7px dot
// (Caltrain's in Signal red) on its trunk where there is one; a picked train as the map's Badge (../Badge.tsx) with
// the Signal pulse. No tail and no ring but focus's.
// The marks are a pointer's: 44px buttons out of the tab order in an aria-hidden layer, as the map's are. The strip in
// the pane is the keyboard's and the screen reader's way to the same trains. A target is wider than what is drawn of
// its train, so a press in it that lands on a station's painted mark, outside the train's own, is the station's
// (`stationUnder`). A Caltrain train only the timetable places sits where the island has it on the map (its chip's
// `between` and `fraction`).
// Between reports a mark moves along its run by the page's clock; a new report corrects it with a Glide along the line
// (../moving.ts › corrected, 600 ms at most); under reduced motion it holds its place until the next report. The
// marks are placed by hand (a transform each), not by rendering: four times a second, and every frame while one
// Glides; between those the layer asks for no frame, and the page can idle. Figures never fade.
// Size: like ./Diagram.tsx this rides in the Lines view's lazy part, and a value it imports from a module some page's
// first script carries cuts that module out into a chunk of its own, which that page then pays for (docs/map.md ›
// Performance budget). So it imports only what every map page's core already holds (the kit's TrainChip, ../chips)
// or what only lazy chunks hold (../moving with the controller, ../Badge with the chrome). The kit's TrainMark, which
// the Bay's and the Area's first script share (../pane/part.ts), it takes from the Bay mode when it is wanted
// (`loadTrainMark`): the Lines mode loads the Bay mode for its pane anyway, and a second import() of a mode the island
// already loads lazily moves no module between chunks (an import() of ../pane/part itself made it an entry of its own
// and cost /map/ 149 B). Trains.test.tsx holds the list.
import type { NetworkVehicle } from "@caltrip/data/live/browser";
import { TrainChip } from "@caltrip/ui";
import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent } from "react";
import { Badge } from "../Badge";
import { netMarkState } from "../chips";
import { CORRECT_MS, corrected } from "../moving";
import { chipSpots } from "./chipSpots";
import { pointAt, SCALE, soloSystem, type DiagramModel, type DiagramSize } from "./model";
import { trainS, type IslandPlace } from "./trainPlace";
import s from "./Trains.module.css";
import type { PanePart } from "../pane/part";

/** The kit's TrainMark. */
type Mark = PanePart["TrainMark"];
let markKit: Mark | null = null;
let markLoad: Promise<Mark> | null = null;

/** The kit's TrainMark from the Bay mode's pane parts (../bay.tsx › bay.pane), once; never imported here (see Size, above). */
export function loadTrainMark(): Promise<Mark> {
  markLoad ??= import("../bay").then(
    (m) => (markKit = m.bay.pane.TrainMark),
    (e: unknown) => {
      markLoad = null;
      throw e;
    },
  );
  return markLoad;
}

/** A Caltrain train's chip, and where the island puts it on the map when it has it (./trainPlace.ts › IslandPlace). */
export type CaltrainChip = { service: "express" | "limited" | "local"; direction: "nb" | "sb" } & Partial<IslandPlace>;

export type TrainsLayerProps = {
  model: DiagramModel;
  /** The lines drawn (../lineSwitch.ts › drawnLines): a train on any other line has no mark. */
  drawn: ReadonlySet<string>;
  size: DiagramSize;
  /**
   * The list the map's layers get (BayMap.tsx › vehiclesRef): the network view's vehicles with the timetable's Caltrain
   * trains. null until the stream or the timetable has given any: draw nothing.
   */
  vehicles: NetworkVehicle[] | null;
  /**
   * Caltrain's chips: service and direction by train number, from the island's `positions`; with the island's own place
   * for it (its MapVehicle's `between` and `fraction`), a train the view names no stop for (the timetable's) is drawn
   * there (./trainPlace.ts › trainS).
   */
  caltrain: ReadonlyMap<string, CaltrainChip>;
  /** Each line's colour for its dots: swatchColor(system, color). */
  colorOf(line: string): string;
  /** The page's clock in ms (BayMap.tsx › pageClock), never Date.now(). */
  clock(): number;
  reduced: boolean;
  /** `?train=` as the island holds it: that mark is the Badge. */
  picked: string | null;
  /** A tap or click on a mark, with the id ../selection.ts reads. The island decides pick or let go. */
  onPick(id: string): void;
  /** A train whose row has focus in the strip: its mark is ringed. */
  ringed?: string | null;
};

/** Marks are placed this often (ms) between reports; every frame while one Glides. */
export const PLACE_MS = 250;
/** The marks' states (ageing) are read again this often (ms). */
const STATE_MS = 5000;
/**
 * A correction longer than this (user units, half a dozen cells: a stop or two) is a jump, as ../moving.ts › JUMP_M is
 * on the map: the tab was hidden or the train misplaced, and nothing sweeps the diagram.
 */
export const JUMP_S = 48;

/** Where a mark is drawn: the report it was last placed from, and a Glide under way from `from` since `since` (performance.now()). */
type Drawn = { asOf: string; line: string; s: number; from?: number; since?: number };

const SERVICE = /express|limited|local/i;

/** A Caltrain train's chip: its service and way from the island's positions, or from the view's own words and direction. */
function caltrainOf(v: NetworkVehicle, known: TrainsLayerProps["caltrain"]): { service: "express" | "limited" | "local"; direction: "nb" | "sb" } {
  const k = known.get(v.id);
  if (k) return k;
  const word = v.label?.match(SERVICE)?.[0]?.toLowerCase() as "express" | "limited" | "local" | undefined;
  // Caltrain's line starts at San Francisco: running toward its start is northbound.
  return { service: word ?? "local", direction: v.reverse ? "nb" : "sb" };
}

/** Where the island puts a Caltrain train on the map, when its chip says (a train only the timetable places has nothing else). */
function islandOf(v: NetworkVehicle, known: TrainsLayerProps["caltrain"]): IslandPlace | null {
  const k = v.system === "caltrain" ? known.get(v.id) : undefined;
  return k?.between ? { between: k.between, fraction: k.fraction } : null;
}

/** The drawn place `s` of a correction `elapsed` ms in, along the line: at once over a jump or under reduced motion. */
export function glideS(from: number, to: number, elapsed: number, reduced: boolean): number {
  return Math.abs(to - from) > JUMP_S ? to : corrected(from, to, elapsed, reduced);
}

/** What of a mark is the train's own, drawn: Caltrain's dot and chip, another system's TrainMark (its parts), the Badge. */
const OWN = "[data-dot], [data-chip], [data-part], [data-host]";

/**
 * A press on a train's 44px target that lands on a station's painted mark, outside the train's own drawn mark, is the
 * station's (WP31 item 2, a tap on a station's mark picks it; the train's target is wider than what is drawn of it):
 * the station's shape under the point. Null when the press is the train's: on its own mark, or over nothing of a
 * station's but its empty target (a Caltrain stop's link), a line, a name or the water.
 */
export function stationUnder(mark: Element, x: number, y: number): Element | null {
  const at = typeof document.elementsFromPoint === "function" ? document.elementsFromPoint(x, y) : [];
  const own = at[0]?.closest(OWN);
  if (!at.length || (own && mark.contains(own))) return null;
  const below = at.find((el) => !el.closest("[data-trains]"));
  return below?.closest("[data-station]") && !below.closest("[data-hit]") ? below : null;
}

export function TrainsLayer(p: TrainsLayerProps) {
  const layer = useRef<HTMLDivElement>(null);
  const drawnRef = useRef(new Map<string, Drawn>());
  // Asks for every frame while a Glide lasts; a no-op while the marks hold still (reduced motion, no trains).
  const glide = useRef(() => {});
  const props = useRef(p);
  props.current = p;
  const [, setBeat] = useState(0);
  // The pick let go a moment ago: its badge Departs back to its mark.
  const [leaving, setLeaving] = useState<string | null>(null);
  const was = useRef(p.picked);
  // Another system's mark is the kit's TrainMark: until it is here its button is (a pick needs none of it); if it can't
  // load, those trains are left out rather than drawn as targets with nothing to see.
  const [Mark, setMark] = useState<Mark | null | false>(() => markKit);

  const now = p.clock();
  const vs = p.vehicles ?? [];
  const byId = new Map(vs.map((v) => [v.id, v]));
  const shown = vs
    .map((v) => ({ v, at: trainS(p.model, v, p.reduced ? Date.parse(v.asOf) : now, islandOf(v, p.caltrain)) }))
    .filter((x): x is { v: NetworkVehicle; at: { line: string; s: number } } => x.at !== null && p.drawn.has(x.at.line))
    .filter(({ v }) => Mark !== false || v.system === "caltrain")
    // The later report on top.
    .sort((a, b) => Date.parse(a.v.asOf) - Date.parse(b.v.asOf) || (a.v.id < b.v.id ? -1 : 1));
  const others = shown.some(({ v }) => v.system !== "caltrain");
  useEffect(() => {
    if (Mark !== null || !others) return undefined;
    let gone = false;
    loadTrainMark().then(
      (m) => !gone && setMark(() => m),
      () => !gone && setMark(false),
    );
    return () => {
      gone = true;
    };
  }, [Mark, others]);
  const solo = soloSystem(p.model, p.drawn);
  const spots = chipSpots(
    p.model,
    p.drawn,
    p.size,
    shown.filter(({ v }) => v.system === "caltrain").map(({ v, at }) => ({ id: v.id, line: at.line, s: at.s, direction: caltrainOf(v, p.caltrain).direction, picked: v.id === p.picked })),
  );

  /** Puts each mark where it is now; all of them, or only those Gliding. True while any still Glides. */
  const place = (perf: number, all: boolean): boolean => {
    const el = layer.current;
    if (!el) return false;
    const { model, drawn, size, clock, reduced, vehicles } = props.current;
    const t = clock(), k = SCALE[size], ids = new Map((vehicles ?? []).map((v) => [v.id, v]));
    let gliding = false;
    for (const mark of el.querySelectorAll<HTMLElement>("[data-train]")) {
      const v = ids.get(mark.dataset.train ?? ""), d = v && drawnRef.current.get(v.id);
      if (!v || !d || (!all && d.from === undefined)) continue;
      const target = trainS(model, v, reduced ? Date.parse(v.asOf) : t, islandOf(v, props.current.caltrain));
      if (!target) continue;
      let at = target.s;
      if (d.from !== undefined) {
        const elapsed = perf - (d.since ?? perf);
        at = glideS(d.from, target.s, elapsed, reduced);
        if (reduced || elapsed >= CORRECT_MS || at === target.s) delete d.from;
        else gliding = true;
      }
      d.s = at;
      const pt = pointAt(model, target.line, at, { drawn, size });
      if (!pt) continue;
      mark.style.transform = `translate(${(pt.x * k).toFixed(2)}px, ${(pt.y * k).toFixed(2)}px)`;
      // Caltrain's arrow points along the line, its way (drawn pointing down, +90°; northbound runs toward the start).
      if (v.system === "caltrain") {
        const back = caltrainOf(v, props.current.caltrain).direction === "nb";
        mark.style.setProperty("--way", `${((pt.angle * 180) / Math.PI - 90 + (back ? 180 : 0)).toFixed(1)}deg`);
      }
    }
    return gliding;
  };

  // Each new report starts a Glide from where its mark is drawn; a train seen for the first time is placed at once.
  // Then every mark is put in its place before paint: after a new list, a size, a set of lines, a pick.
  useLayoutEffect(() => {
    const perf = performance.now(), seen = drawnRef.current;
    for (const id of [...seen.keys()]) if (!byId.has(id)) seen.delete(id);
    for (const { v, at } of shown) {
      const d = seen.get(v.id);
      if (!d || d.line !== at.line) seen.set(v.id, { asOf: v.asOf, line: at.line, s: at.s });
      else if (d.asOf !== v.asOf) Object.assign(d, { asOf: v.asOf, from: d.s, since: perf });
    }
    if (place(perf, true)) glide.current();
  });

  // Between reports the marks move on by the clock: all of them each PLACE_MS, and every frame while one Glides. Between
  // those the layer asks the page for no frame, so a phone left on Lines can idle. Not under reduced motion.
  const any = shown.length > 0;
  useEffect(() => {
    if (p.reduced || !any) return undefined;
    let raf = 0, timer: ReturnType<typeof setTimeout> | undefined, last = performance.now();
    const frame = (t: number, all: boolean) => {
      raf = 0;
      if (all) last = t;
      if (place(t, all)) raf = requestAnimationFrame((u) => frame(u, u - last >= PLACE_MS));
      else
        timer = setTimeout(() => {
          timer = undefined;
          raf = requestAnimationFrame((u) => frame(u, true));
        }, Math.max(0, last + PLACE_MS - performance.now()));
    };
    // A new report has begun a Glide (the layout effect, above): a frame each frame until it ends.
    glide.current = () => {
      if (raf) return;
      clearTimeout(timer);
      timer = undefined;
      raf = requestAnimationFrame((u) => frame(u, u - last >= PLACE_MS));
    };
    raf = requestAnimationFrame((u) => frame(u, true));
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(timer);
      glide.current = () => {};
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.reduced, any]);

  // A report gets old with no new one: its mark's state is read again now and then.
  useEffect(() => {
    if (!any) return undefined;
    const id = setInterval(() => setBeat((n) => n + 1), STATE_MS);
    return () => clearInterval(id);
  }, [any]);

  useLayoutEffect(() => {
    if (was.current !== p.picked) setLeaving(was.current);
    was.current = p.picked;
  }, [p.picked]);

  const pick = (e: MouseEvent<HTMLButtonElement>) => {
    // The island decides; the region's own click (a pick let go on the empty diagram) is not this one.
    e.stopPropagation();
    const mark = e.currentTarget;
    // A pointer's press (a click from a key has no place) on a station's painted mark, outside the train's own: the
    // station's, handed to the drawing as if no train were there, where the region's delegation picks it (./lines.tsx).
    const station = e.detail > 0 ? stationUnder(mark, e.clientX, e.clientY) : null;
    if (station) {
      station.dispatchEvent(new globalThis.MouseEvent("click", { bubbles: true, cancelable: true, clientX: e.clientX, clientY: e.clientY, detail: e.detail }));
      return;
    }
    const id = mark.dataset.train;
    if (id) props.current.onPick(id);
  };

  return (
    <div ref={layer} className={s.layer} data-trains="" aria-hidden="true" data-size={p.size}>
      {shown.map(({ v, at }) => {
        const state = netMarkState(v, now);
        const picked = v.id === p.picked, ringed = v.id === p.ringed;
        const cal = v.system === "caltrain" ? caltrainOf(v, p.caltrain) : null;
        const side = spots.get(v.id);
        const badge = picked || v.id === leaving;
        return (
          <button
            key={v.id}
            type="button"
            tabIndex={-1}
            className={s.mark}
            data-train={v.id}
            data-line={v.line}
            data-system={v.system}
            data-state={state}
            data-picked={picked ? "" : undefined}
            data-ringed={ringed ? "" : undefined}
            onClick={pick}
            // A pointer's mark never takes focus from the region (it is out of the tab order and hidden from assistive technology).
            onMouseDown={(e) => e.preventDefault()}
          >
            {cal ? (
              <>
                <span className={s.dot} data-dot="" />
                <span className={s.chip} data-chip="" data-side={side} data-way={cal.direction}>
                  <svg className={s.way} viewBox="0 0 10 12" aria-hidden="true" focusable="false">
                    <path d="M5 1v9M1.5 7 5 10.5 8.5 7" />
                  </svg>
                  <TrainChip number={v.id} service={cal.service} size="sm" />
                </span>
              </>
            ) : Mark ? (
              <Mark state={state} system={v.system} color={p.colorOf(v.line)} className={s.tm} />
            ) : null}
            {ringed ? <span className={s.ring} data-ring="" /> : null}
            {badge ? (
              <span className={s.host} data-host="">
                <Badge
                  system={v.system}
                  service={cal?.service}
                  lineColor={solo === v.system && !cal ? p.colorOf(v.line) : undefined}
                  reduced={p.reduced}
                  open={picked}
                />
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
