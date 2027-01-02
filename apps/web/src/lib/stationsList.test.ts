import { describe, expect, it } from "vitest";
import { SYSTEMS } from "@caltrip/data/network";
import { pageNetwork, type PageLine, type PageNetwork, type PageStation } from "../baymap/server";
import { SITE_REGIONS } from "./region";
import { regionList } from "./region-network";
import { endName, stationHref, stationsList } from "./stationsList";

const line = (id: string, system: PageLine["system"], name: string, color: string, stops: number[]): PageLine => ({ id, system, name, color, stops, shape: [], side: 0, slot: 0, facing: 1, lengthM: 1 });
const station = (id: string, system: PageStation["system"], name: string, change: PageStation["change"] = []): PageStation => ({ id, system, name, change, at: [0, 0], rank: 1, on: [] });
/** Two systems: BART's lines out of the key's order and sharing a station, one stop on no line; Stanford only in the schedule. */
const net: PageNetwork = {
  about: { feed: "RG", version: "t", built: "2026-12-21", weekday: "20261223", saturday: "20261226" },
  lines: [
    line("bart:red", "bart", "Red", "#ff0000", [3, 4]),
    line("bart:green", "bart", "Green", "", [5, 3, 4]),
    line("caltrain", "caltrain", "Caltrain", "#15171c", [0, 1, 2]),
  ],
  stations: [
    station("san-francisco", "caltrain", "San Francisco"),
    station("millbrae", "caltrain", "Millbrae", ["bart"]),
    station("gilroy", "caltrain", "Gilroy"),
    station("bart:shared", "bart", "San Leandro BART"),
    station("bart:daly", "bart", "Daly City BART"),
    station("bart:berryessa", "bart", "Berryessa Station"),
    station("bart:loose", "bart", "Nowhere"),
  ],
  interchanges: {}, empty: [], spacing: {},
};
const caltrain = [
  { id: "san-francisco", name: "San Francisco", zone: 1, served: true, express: true },
  { id: "millbrae", name: "Millbrae", zone: 2, served: true },
  { id: "stanford", name: "Stanford", zone: 3, served: false },
  { id: "gilroy", name: "Gilroy", zone: 6, served: true },
];

describe("stationsList", () => {
  it("links Caltrain to its page and any other station to the Lines view", () => {
    expect(stationHref({ id: "millbrae", system: "caltrain" })).toBe("/stations/millbrae/");
    expect(stationHref({ id: "bart:embarcadero-bart", system: "bart" })).toBe("/map/lines/?stop=bart:embarcadero-bart");
  });
  it("links a station of a system with a published timetable to its page, and no two in a region to one page", () => {
    for (const region of SITE_REGIONS) {
      const pages = (region.prefix ? regionList(region).stations : pageNetwork().stations).filter((s) => region.timed.includes(s.system)).map((s) => stationHref(s, region));
      expect(pages.length, region.id).toBeGreaterThan(0);
      expect(new Set(pages).size, region.id).toBe(pages.length);
      for (const p of pages) expect(p).toMatch(new RegExp(`^${region.prefix}/stations/[a-z0-9-]+/$`));
    }
  });
  it("names a line's end without the feed's trailing words", () => {
    expect(endName("Millbrae BART")).toBe("Millbrae");
    expect(endName("San Jose Diridon Station")).toBe("San Jose Diridon");
    expect(endName("UCSF / Chase Center")).toBe("UCSF / Chase Center");
    expect(endName("Richmond BART/Amtrak")).toBe("Richmond");
    expect(endName("Balboa Park BART/Mezzanine Level")).toBe("Balboa Park");
    expect(endName("Angel Island-No Service to Tiburon")).toBe("Angel Island");
    expect(endName("Santa Clara Caltrain Station")).toBe("Santa Clara");
    expect(endName("Santa Clara Caltrain")).toBe("Santa Clara");
    expect(endName("San Francisco Ferry Terminal")).toBe("San Francisco Ferry Terminal");
  });
  it("orders systems, then lines by the key's order, each with its stops in travel order", () => {
    const l = stationsList(net, caltrain);
    expect(l.built).toBe("2026-12-21");
    expect(l.lines.map((x) => x.id)).toEqual(["caltrain", "bart:green", "bart:red"]);
    expect(l.lines[1]).toMatchObject({ label: "Green", said: "BART Green line", ends: "Berryessa to Daly City", color: "var(--ct-system-bart)" });
    expect(l.lines[1]!.stops.map((i) => l.stations[i]!.name)).toEqual(["Berryessa", "San Leandro", "Daly City"]);
    expect(l.lines[2]!.color).toBe("#ff0000");
    expect(l.lines[0]!.color, "Caltrain's near-black is its mark's ink, so it shows on a dark page").toBe("var(--ct-ink)");
  });
  it("has every station once, and a Caltrain station only the schedule knows in its place on the line", () => {
    const l = stationsList(net, caltrain);
    expect(l.stations.map((s) => s.id).sort()).toEqual([...net.stations.map((s) => s.id), "stanford"].sort());
    expect(l.lines[0]!.stops.map((i) => l.stations[i]!.id)).toEqual(["san-francisco", "millbrae", "stanford", "gilroy"]);
    expect(l.stations.find((s) => s.id === "stanford")).toMatchObject({ zone: 3, unserved: true, href: "/stations/stanford/" });
    expect(l.stations.find((s) => s.id === "san-francisco")).toMatchObject({ zone: 1, express: true });
    expect(l.stations.find((s) => s.id === "millbrae")).toMatchObject({ change: ["bart"] });
    expect(l.stations.find((s) => s.id === "millbrae")).not.toHaveProperty("unserved");
  });
  it("lists a stop once on a line that comes back to it, and says it does", () => {
    const loop = { ...net, lines: [line("bart:loop", "bart", "Loop", "", [3, 4, 3])] };
    const l = stationsList(loop, caltrain).lines.find((x) => x.id === "bart:loop")!;
    expect(l.stops).toHaveLength(2);
    expect(l.ends).toBe("From San Leandro and back");
  });
  it("holds this week's network: every station of every system, each line with stops", () => {
    const n = pageNetwork(), l = stationsList(n, []);
    expect(l.stations).toHaveLength(n.stations.length);
    expect([...new Set(l.lines.map((x) => x.system))]).toEqual(SYSTEMS.filter((s) => !n.empty.includes(s)));
    for (const x of l.lines) expect(new Set(x.stops).size, x.id).toBe(x.stops.length);
  });
});
