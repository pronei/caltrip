import { describe, expect, it } from "vitest";
import { collisions, placeLabels } from "./labels";
import { buildMarks } from "./marks";
import { defaultDrawn, SIZES } from "./model";
import { placeNames } from "./names";
import { diagramModel } from "./server";
import { drawnSets } from "./testSets";

const m = diagramModel();
const place = (drawn: ReadonlySet<string>) => {
  const names = placeNames(m, drawn);
  const marks = buildMarks(m, drawn, names);
  return { names, marks, placement: placeLabels(m, drawn, names, marks) };
};

// With BART off, Muni's own name for Balboa Park ("Balboa Park BART/Mezzanine Level", three lines at Whole network)
// reaches Bayshore's name across the Caltrain line; every other side for either collides with more.
const KNOWN: Record<string, string[]> = {
  "the usual four but bart network": ["name:bayshore x name:muni:15418"],
  "all six but bart network": ["name:bayshore x name:muni:15418"],
};

describe("line names, end chips and counts", () => {
  it.each(drawnSets(m).flatMap(([label, drawn]) => SIZES.map((size) => [label, size, drawn] as const)))(
    "%s at %s: no word or chip overlaps a station name, a mark, a stroke or another word",
    (label, size, drawn) => {
      const { names, marks, placement } = place(drawn);
      const found = collisions(m, drawn, size, names, marks, placement);
      expect(found.filter((c) => !(KNOWN[`${label} ${size}`] ?? []).includes(c))).toEqual([]);
    },
  );

  const everySize = drawnSets(m).filter(([label]) => label === "the usual four" || label.startsWith("the usual four but") || (label.endsWith(" alone") && label !== "ferry alone"));
  it.each(everySize)("%s: every drawn line is named at every size, by a line name or an end chip", (_label, drawn) => {
    const { placement } = place(drawn);
    for (const size of SIZES) expect(placement.unnamed[size], size).toEqual([]);
  });

  const lineSizes = drawnSets(m).filter(([label]) => !everySize.some(([l]) => l === label));
  it.each(lineSizes)("%s: every drawn line is named at Lines and at Every stop", (_label, drawn) => {
    const { placement } = place(drawn);
    expect(placement.unnamed.lines).toEqual([]);
    expect(placement.unnamed.stops).toEqual([]);
  });

  it("names the Holly Trolley at Whole network with the usual four on", () => {
    const { placement } = place(defaultDrawn(m));
    const at = (p: { at: readonly string[] }) => p.at.includes("network");
    const byLabel = placement.labels.some((l) => at(l) && l.lines.includes("vta:holly-trolley"));
    const byChip = placement.ends.some((e) => at(e) && e.lines.some((l) => l.id === "vta:holly-trolley"));
    expect(byLabel || byChip).toBe(true);
  });

  it("places the same words in the same places every time", () => {
    const a = place(defaultDrawn(m)).placement;
    const b = place(new Set(defaultDrawn(m))).placement;
    expect(JSON.stringify(b)).toBe(JSON.stringify(a));
  });
});
