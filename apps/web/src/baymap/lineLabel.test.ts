import raw from "@caltrip/data/generated/network.json";
import type { Network } from "@caltrip/data/network";
import { describe, expect, it } from "vitest";
import { lineLabel, lineOffSaid, lineSaid } from "./lineLabel";

const NETWORK = raw as unknown as Network;
const every = NETWORK.systems.flatMap((s) => s.lines.map((l) => ({ id: l.id, system: s.id, name: l.name })));

describe("lineLabel", () => {
  it("names each line as riders say it (board 27)", () => {
    const by = (id: string) => lineLabel(every.find((l) => l.id === id)!);
    expect(["bart:green", "bart:yellow", "vta:blue-line", "vta:holly-trolley", "muni:n", "rail:ace", "rail:cc"].map(by)).toEqual(["Green", "Yellow", "Blue", "Holly Trolley", "N", "ACE", "Capitol Corridor"]);
    expect(NETWORK.systems.find((s) => s.id === "ferry")!.lines.map((l) => lineLabel({ id: l.id, system: "ferry", name: l.name })).sort()).toEqual(
      ["Alameda Seaplane", "Angel Island", "Harbor Bay", "Larkspur", "Oakland & Alameda", "Richmond", "Sausalito", "South San Francisco", "Tiburon", "Triangle", "Vallejo", "Water Shuttle"],
    );
    expect(by("caltrain")).toBe("Caltrain");
  });
  it("never gives two lines of one system the same label, over the committed network file", () => {
    for (const s of NETWORK.systems) {
      const labels = s.lines.map((l) => lineLabel({ id: l.id, system: s.id, name: l.name }));
      expect(new Set(labels).size, s.id).toBe(labels.length);
      for (const label of labels) expect(label, s.id).not.toMatch(/^\s*$|Ferry$|San Francisco Ferry|\sLine$/);
    }
  });
  it("says a line in full with its system's word first", () => {
    const said = (id: string) => lineSaid(every.find((l) => l.id === id)!);
    expect(["bart:green", "vta:blue-line", "vta:holly-trolley", "muni:n", "ferry:lssf", "rail:ace", "rail:cc", "caltrain"].map(said)).toEqual(
      ["BART Green line", "VTA Blue line", "VTA Holly Trolley", "Muni N", "Larkspur ferry", "ACE", "Capitol Corridor", "Caltrain"],
    );
  });
  it("says a train let go because its line alone was switched off, in the network file's name for the line", () => {
    expect(lineOffSaid("bart", "BART", "Green")).toBe("BART’s Green line is off, so its train is no longer followed.");
    expect(lineOffSaid("vta", "VTA light rail", "Blue Line")).toBe("VTA light rail’s Blue Line is off, so its train is no longer followed.");
    expect(lineOffSaid("ferry", "Ferries", "Larkspur - San Francisco Ferry")).toBe("The Larkspur - San Francisco Ferry route is off, so the boat is no longer followed.");
    expect(lineOffSaid("muni", "Muni Metro", "")).toBe("Muni Metro’s line is off, so its train is no longer followed.");
  });
});
