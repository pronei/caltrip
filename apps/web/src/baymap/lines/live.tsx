// The Lines view's lazy part (./lines.tsx imports it with import() after hydration, when it is needed): the model from
// /map/diagram.json and the drawing (./Diagram.tsx) for the systems switched on. Everything the drawing needs (the
// model's geometry, the names, the labels) comes with this chunk, so no page's first script carries it. WP31's trains
// are mounted here over the drawing (./Trains.tsx), with the picks, and the Lines pane's parts come from here too (the
// station card, the strip, the size gesture); WP32 hands it the lines switched on one by one.
// Like ./lines.tsx, nothing here (nor in the drawing) imports the core's modules at run time: each would be cut out of
// the core's chunks and cost every map page's first script.
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import type { MapVehicle } from "../../map/model";
import type { SystemsOn } from "../systems";
import { Diagram, swatchColor } from "./Diagram";
import type { DiagramModel, DiagramSize } from "./model";
import { TrainsLayer, type TrainsLayerProps } from "./Trains";

let asked: Promise<DiagramModel> | null = null;

/** The model, fetched once per page (a failed fetch is asked again next time). */
export function loadDiagram(url: string): Promise<DiagramModel> {
  asked ??= fetch(url)
    .then((r) => (r.ok ? (r.json() as Promise<DiagramModel>) : Promise.reject(new Error(`${url}: HTTP ${r.status}`))))
    .catch((err: unknown) => {
      asked = null;
      throw err;
    });
  return asked;
}

/**
 * Every line of a system that is on, but those switched off one by one: what the drawing shows. ../lineSwitch.ts ›
 * drawnLines restated over the model's lines, which carry their system (importing it would cut it out of its chunk).
 */
export function drawnFor(m: DiagramModel, on: SystemsOn, off: ReadonlySet<string> = NONE): Set<string> {
  return new Set(m.lines.filter((l) => on[l.system] && !off.has(l.id)).map((l) => l.id));
}
const NONE: ReadonlySet<string> = new Set();

/** The trains' layer's own props that the view hands in (WP31): the rest (the model, what is drawn, the size, each line's colour) are the drawing's. */
export type LiveTrains = Pick<TrainsLayerProps, "vehicles" | "clock" | "picked" | "onPick" | "ringed"> & {
  /**
   * Caltrain's trains as the island reads them: each chip's service and way, and the two stations it is between (and
   * how far), which place a train the timetable alone places (its vehicle names no stop: ./Trains.tsx › islandOf).
   */
  caltrain: readonly (Pick<MapVehicle, "train" | "service" | "direction"> & Partial<Pick<MapVehicle, "between" | "fraction">>)[];
};

export type LiveDiagramProps = {
  model: DiagramModel;
  systems: SystemsOn;
  off?: ReadonlySet<string>;
  size: DiagramSize;
  reduced?: boolean;
  /** The line chosen in the strip, the station picked, and the station whose row has focus (./Diagram.tsx). */
  chosen?: string | null;
  pickedStop?: string | null;
  ringedStop?: string | null;
  /** Every train on the lines drawn (./Trains.tsx), once the island hands them in. */
  trains?: LiveTrains;
};

export { attachSizeGesture } from "./gesture";
export { StationCard } from "./StationCard";
export { Strip } from "./LineStrip";

/**
 * Caltrain's chips by number, with where the island has each train (`between`, `fraction`): ../../map/model.ts ›
 * chipService, restated (importing it would cut it out of its chunk).
 */
export function caltrainChips(trains: LiveTrains["caltrain"]): TrainsLayerProps["caltrain"] {
  return new Map(
    trains.map((t) => [
      String(t.train),
      { service: t.service === "express" || t.service === "limited" ? t.service : "local", direction: t.direction, ...(t.between ? { between: t.between, fraction: t.fraction } : {}) },
    ]),
  );
}
type Leaving = { lines: ReadonlySet<string>; drawn: ReadonlySet<string>; going: boolean };

/**
 * Doors' length, motion.json's dur.doors, as the kit's DUR has it (live.test.tsx holds the two equal): importing the
 * kit's motion values here would cut them out of their chunk into one of their own in every map page's first script.
 */
export const DOORS_MS = 220;

/**
 * The drawing for the systems and lines on now, at the size the view has. A line switched off (or every line of a
 * system switched off) keeps its runs, as they were, for one Depart over the new drawing, then is dropped
 * (Doors' 220 ms, motion.json); under reduced motion it goes at once. Its bundle redraws closed at once: board 29's
 * Carry of the lines beside it is listed in the handoff as a difference.
 */
export function LiveDiagram({ model, systems, off, size, reduced = false, chosen, pickedStop, ringedStop, trains }: LiveDiagramProps) {
  const drawn = useMemo(() => drawnFor(model, systems, off), [model, systems, off]);
  const colors = useMemo(() => new Map(model.lines.map((l) => [l.id, swatchColor(l.system, l.color)])), [model]);
  const chips = useMemo(() => caltrainChips(trains?.caltrain ?? []), [trains?.caltrain]);
  const [leaving, setLeaving] = useState<Leaving | null>(null);
  const before = useRef(drawn);
  // Before paint, so the line never blinks out between the new drawing and its Depart. Its runs are painted whole
  // first: two frames on (one to paint them, one to flip) they are going, and Doors' length later they are dropped.
  useLayoutEffect(() => {
    const was = before.current;
    before.current = drawn;
    if (was === drawn) return undefined;
    const gone = new Set([...was].filter((id) => !drawn.has(id)));
    if (reduced || !gone.size) {
      setLeaving(null);
      return undefined;
    }
    setLeaving({ lines: gone, drawn: was, going: false });
    let t: ReturnType<typeof setTimeout> | undefined;
    let f = requestAnimationFrame(() => {
      f = requestAnimationFrame(() => {
        setLeaving((l) => l && { ...l, going: true });
        t = setTimeout(() => setLeaving(null), DOORS_MS);
      });
    });
    return () => {
      cancelAnimationFrame(f);
      clearTimeout(t);
    };
  }, [drawn, reduced]);
  return (
    <Diagram model={model} drawn={drawn} size={size} leaving={leaving} chosen={chosen} pickedStop={pickedStop} ringedStop={ringedStop}>
      {trains ? (
        <TrainsLayer
          model={model}
          drawn={drawn}
          size={size}
          vehicles={trains.vehicles}
          caltrain={chips}
          colorOf={(id) => colors.get(id) ?? "var(--ct-ink)"}
          clock={trains.clock}
          reduced={reduced}
          picked={trains.picked}
          onPick={trains.onPick}
          ringed={trains.ringed}
        />
      ) : null}
    </Diagram>
  );
}
