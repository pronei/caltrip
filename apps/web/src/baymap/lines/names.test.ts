import { SYSTEMS } from "@caltrip/data/network";
import { describe, expect, it } from "vitest";
import { drawnSets } from "./testSets";
import { linePictureName, lineShort, systemWord } from "./lineName";
import { defaultDrawn, SIZES } from "./model";
import {
  findNameOverlaps,
  findNamesOutOfBounds,
  findNameStrokeCrossings,
  nameShows,
  placeNames,
  terminalNames,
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

  // The owner's review, 2026-12-15: with ferries on, the tie from Embarcadero BART to the San Francisco Ferry Terminal
  // ran through Embarcadero's name, which the stroke check did not see. A tie is a stroke too.
  it("counts a tie as a stroke: Embarcadero BART written above its mark would cross its tie to the ferry", () => {
    const all = new Set(m.lines.map((l) => l.id));
    const emb = m.stations.find((s) => s.id === "bart:embarcadero-bart")!;
    expect(emb.side).toBe("NW");
    expect(placeNames(m, all).find((n) => n.id === "bart:embarcadero-bart")!.lines).toEqual(["Embarcadero", "BART"]);
    expect(placeNames(m, all).find((n) => n.id === "ferry:san-francisco-ferry-terminal")!.lines).toEqual(["San Francisco Ferry"]);
    const was = { ...emb };
    try {
      Object.assign(emb, { side: "N", wrap: undefined });
      for (const size of SIZES) {
        expect(findNameStrokeCrossings(m, all, size).map((h) => `${h.station} ${h.line}`)).toContain(
          "bart:embarcadero-bart tie:bart:embarcadero-bart",
        );
      }
    } finally {
      Object.assign(emb, was);
    }
  });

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

  // The owner's review, 2026-12-15: ferry terminals' long names sprawled over the Bay at the Lines size.
  const ferries = new Set([...def, ...m.lines.filter((l) => l.system === "ferry").map((l) => l.id)]);
  const ferryNames = (size: "network" | "lines" | "stops") =>
    placeNames(m, ferries).filter((n) => m.stations.find((s) => s.id === n.id)!.system === "ferry" && nameShows(n, size)).map((n) => n.id).sort();
  it("at the Lines size names only a ferry terminal that connects; at Whole network as before; at Every stop all", () => {
    expect(ferryNames("lines")).toEqual(["ferry:san-francisco-ferry-terminal"]);
    const terminals = m.stations.filter((s) => s.system === "ferry").map((s) => s.id).sort();
    expect(ferryNames("stops")).toEqual(terminals);
    // Whole network: every terminal at a line's end, as before (Vallejo is not one, and waits for Every stop).
    expect(ferryNames("network")).toEqual(terminals.filter((id) => id !== "ferry:vallejo-ferry-terminal"));
    // The drawing says so in `data-at` for the CSS (Diagram.module.css): a name left out at Lines.
    const oakland = placeNames(m, ferries).find((n) => n.id === "ferry:7209")!;
    expect(oakland).toMatchObject({ from: "network", at: ["network", "stops"] });
    expect(placeNames(m, ferries).find((n) => n.id === "ferry:san-francisco-ferry-terminal")!.at).toBeUndefined();
  });

  it("shortens each ferry terminal's name by one rule, keeping it unique, and writes the short name", () => {
    const t = terminalNames(m);
    const before = m.stations.filter((s) => s.system === "ferry").map((s) => [s.name, t.get(s.id) ?? s.name]);
    // The fifteen terminals, before and after (docs/handoff/lines-owner-review.md lists the same).
    expect(before).toEqual([
      ["Angel Island-No Service to Tiburon", "Angel Island-No Service to Tiburon"],
      ["Sausalito", "Sausalito"],
      ["Larkspur", "Larkspur"],
      ["Tiburon-No Service to Angel Island", "Tiburon-No Service to Angel Island"],
      ["South San Francisco Ferry Terminal", "South San Francisco Ferry"],
      ["Harbor Bay Ferry Terminal", "Harbor Bay"],
      ["Alameda Seaplane Lagoon Ferry Terminal", "Alameda Seaplane Lagoon"],
      ["Main Street Alameda Ferry Terminal", "Main Street Alameda"],
      ["Oakland Ferry Terminal", "Oakland"],
      ["Richmond Ferry Terminal", "Richmond"],
      ["Mare Island Ferry Terminal", "Mare Island"],
      ["Oakland Jack London Square Water Shuttle Dock", "Oakland Jack London Square Water Shuttle"],
      ["Alameda Bohol Circle Immigrant Park Dock", "Alameda Bohol Circle Immigrant Park"],
      ["San Francisco Ferry Terminal", "San Francisco Ferry"],
      ["Vallejo Ferry Terminal", "Vallejo"],
    ]);
    // Unique among the terminals and against every other station's name on the diagram.
    const shorts = before.map(([, s]) => s);
    expect(new Set(shorts).size).toBe(shorts.length);
    const others = new Set(m.stations.filter((s) => s.system !== "ferry").map((s) => s.name));
    for (const s of shorts) expect(others.has(s), s).toBe(false);
    // The drawing writes the short name; the network file's stays the name's `text`.
    const sf = placeNames(m, ferries).find((n) => n.id === "ferry:san-francisco-ferry-terminal")!;
    expect(sf.text).toBe("San Francisco Ferry Terminal");
    expect(sf.lines.join(" ")).toBe("San Francisco Ferry");
    // The rule itself: the first end whose rest is free; a taken rest tries the next; none left keeps the name.
    const fake = (names: string[]) => ({ stations: names.map((name, i) => ({ id: `ferry:${i}`, name, system: i < 2 ? "ferry" : "caltrain" })) }) as unknown as Parameters<typeof terminalNames>[0];
    expect([...terminalNames(fake(["Pier Ferry Terminal", "Cove Dock", "Pier"])).values()]).toEqual(["Pier Ferry", "Cove"]);
    expect([...terminalNames(fake(["A Terminal", "A Dock"])).values()]).toEqual([]);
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
