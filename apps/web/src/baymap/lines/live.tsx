// The Lines view's lazy part (./lines.tsx imports it with import() after hydration, when it is needed): the model from
// /map/diagram.json and the drawing (./Diagram.tsx) for the systems switched on. Everything the drawing needs (the
// model's geometry, the names, the labels) comes with this chunk, so no page's first script carries it. WP31 mounts
// its trains here, over the drawing; WP32 hands it the lines switched on one by one.
// Like ./lines.tsx, nothing here (nor in the drawing) imports the core's modules at run time: each would be cut out of
// the core's chunks and cost every map page's first script.
import { useMemo } from "react";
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
 * Every line of a system that is on, but those switched off one by one: what the drawing shows. ../systems.ts ›
 * drawnLines restated over the model's lines, which carry their system (importing it would cut it out of the core's chunk).
 */
export function drawnFor(m: DiagramModel, on: SystemsOn, off: ReadonlySet<string> = NONE): Set<string> {
  return new Set(m.lines.filter((l) => on[l.system] && !off.has(l.id)).map((l) => l.id));
}
const NONE: ReadonlySet<string> = new Set();

export type LiveDiagramProps = { model: DiagramModel; systems: SystemsOn; off?: ReadonlySet<string>; size: DiagramSize };

/**
 * The drawing for the systems and lines on now, at the size the view has. A line switched off goes at once and its
 * bundle redraws closed (board 29 asks for a Depart and a Carry; listed in the handoff as a difference).
 */
export function LiveDiagram({ model, systems, off, size }: LiveDiagramProps) {
  const drawn = useMemo(() => drawnFor(model, systems, off), [model, systems, off]);
  return <Diagram model={model} drawn={drawn} size={size} />;
}
