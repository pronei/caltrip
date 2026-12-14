import { SYSTEMS } from "@caltrip/data/network";
import { describe, expect, it } from "vitest";
import { drawnSets } from "./testSets";
import { linePictureName, lineShort, systemWord } from "./lineName";
import { defaultDrawn, SIZES } from "./model";
import {
  findNameOverlaps,
  findNamesOutOfBounds,
  findNameStrokeCrossings,
  placeNames,
  wrapStationName,
} from "./names";
import { diagramModel } from "./server";

describe("lineName", () => {
  it("leads with the system word for systems that share colour names", () => {
    expect(linePictureName({ id: "bart:blue", system: "bart", name: "Blue" })).toBe("BART Blue");
    expect(linePictureName({ id: "vta:blue-line", system: "vta", name: "Blue Line" })).toBe("VTA Blue");
    expect(linePictureName({ id: "muni:n", system: "muni", name: "N" })).toBe("Muni N");
    expect(linePictureName({ id: "caltrain", system: "caltrain", name: "Caltrain" })).toBe("Caltrain");
    expect(linePictureName({ id: "rail:ace", system: "rail", name: "Altamont Commuter Express" })).toBe("ACE");
    expect(linePictureName({ id: "rail:cc", system: "rail", name: "Capitol Corridor" })).toBe("Capitol Corridor");
    expect(linePictureName({ id: "ferry:vjo", system: "ferry", name: "Vallejo - San Francisco Ferry" })).toBe("Ferry Vallejo");
    expect(systemWord("rail")).toBe("");
    expect(lineShort({ id: "ferry:oas", system: "ferry", name: "Oakland & Alameda Water Shuttle" })).toBe("Water Shuttle");
  });

  it("gives every line in the committed network a unique picture name within its system", () => {
    const m = diagramModel();
    for (const sys of SYSTEMS) {
      const names = m.lines.filter((l) => l.system === sys).map((l) => linePictureName(l));
      expect(new Set(names).size, `duplicate line picture names in ${sys}`).toBe(names.length);
    }
  });
});

describe("station name collision checks at all three sizes", () => {
  const m = diagramModel();
  const def = defaultDrawn(m);

  // With BART off, Muni's own name for Balboa Park ("Balboa Park BART/Mezzanine Level", three lines at Whole network)
  // reaches Bayshore's name across the Caltrain line; every other side for either collides with more (see labels.test.ts).
  const KNOWN: Record<string, string[]> = {
    "the usual four but bart network": ["bayshore/muni:15418"],
    "all six but bart network": ["bayshore/muni:15418"],
  };

  it.each(drawnSets(m).flatMap(([label, drawn]) => SIZES.map((size) => [label, size, drawn] as const)))(
    "%s at %s: zero name overlaps, zero stroke crossings, zero out-of-bounds",
    (label, size, drawn) => {
      const known = KNOWN[`${label} ${size}`] ?? [];
      expect(findNameOverlaps(m, drawn, size).filter((o) => !known.includes(`${o.a}/${o.b}`))).toEqual([]);
      expect(findNameStrokeCrossings(m, drawn, size)).toEqual([]);
      expect(findNamesOutOfBounds(m, drawn, size)).toEqual([]);
    },
  );

  it("splits a join's name cleanly when one side is switched off and drops unserved stations", () => {
    const noBart = new Set([...def].filter((id) => !id.startsWith("bart:")));
    const names = placeNames(m, noBart);
    const ids = new Set(names.map((n) => n.id));
    // Millbrae stays (Caltrain), BART Millbrae & BART-only West Oakland disappear.
    expect(ids.has("millbrae")).toBe(true);
    expect(ids.has("bart:millbrae-bart")).toBe(false);
    expect(ids.has("bart:901109")).toBe(false);
    // Switching Caltrain off leaves BART Millbrae named on its own.
    const bartOnly = new Set(m.lines.filter((l) => l.system === "bart").map((l) => l.id));
    const bartNames = new Set(placeNames(m, bartOnly).map((n) => n.id));
    expect(bartNames.has("bart:millbrae-bart")).toBe(true);
    expect(bartNames.has("millbrae")).toBe(false);
  });

  it("wrapStationName keeps short names on one line and wraps long names cleanly without dropping words", () => {
    expect(wrapStationName("Millbrae")).toEqual(["Millbrae"]);
    const wrapped2 = wrapStationName("Civic Center BART", 16);
    expect(wrapped2).toHaveLength(2);
    expect(wrapped2.join(" ")).toBe("Civic Center BART");
    const wrapped3 = wrapStationName("Oakland Jack London Square Water Shuttle Dock", 16);
    expect(wrapped3).toHaveLength(3);
    expect(wrapped3.join(" ")).toBe("Oakland Jack London Square Water Shuttle Dock");
  });
});
