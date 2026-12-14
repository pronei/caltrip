// The Lines view's lazy part (./lines.tsx imports it with import() after hydration, when it is needed): the model from
// /map/diagram.json and the drawing (./Diagram.tsx) for the systems switched on. Everything the drawing needs (the
// model's geometry, the names, the labels) comes with this chunk, so no page's first script carries it. WP31 mounts
// its trains here, over the drawing; WP32 hands it the lines switched on one by one.
// Like ./lines.tsx, nothing here (nor in the drawing) imports the core's modules at run time: each would be cut out of
// the core's chunks and cost every map page's first script.
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import type { SystemsOn } from "../systems";
import { Diagram } from "./Diagram";
import type { DiagramModel, DiagramSize } from "./model";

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

export type LiveDiagramProps = { model: DiagramModel; systems: SystemsOn; off?: ReadonlySet<string>; size: DiagramSize; reduced?: boolean };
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
export function LiveDiagram({ model, systems, off, size, reduced = false }: LiveDiagramProps) {
  const drawn = useMemo(() => drawnFor(model, systems, off), [model, systems, off]);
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
  return <Diagram model={model} drawn={drawn} size={size} leaving={leaving} />;
}
