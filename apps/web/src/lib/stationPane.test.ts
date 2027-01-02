import { describe, expect, it } from "vitest";
import { pageNetwork, type PageLine, type PageNetwork, type PageStation } from "../baymap/server";
import { emptyBoard, paneFile, paneUrl, routeCards } from "./stationPane";
import { STATIONS } from "./schedule";
import photos from "../stations/photos.json";

const line = (id: string, system: PageLine["system"], name: string, color: string, stops: number[]): PageLine => ({ id, system, name, color, stops, shape: [], side: 0, slot: 0, facing: 1, lengthM: 1 });
const station = (id: string, system: PageStation["system"], name: string, at: [number, number], change: PageStation["change"] = []): PageStation => ({ id, system, name, change, at, rank: 1, on: [] });
/** Millbrae's two stations with a farther one of BART's first, a station on two lines, and one on none. */
const net: PageNetwork = {
  about: { feed: "RG", version: "t", built: "2026-12-21", weekday: "20261223", saturday: "20261226" },
  lines: [
    line("bart:red", "bart", "Red", "#ff0000", [2, 3, 4]),
    line("bart:yellow", "bart", "Yellow", "#ffff33", [3, 4]),
    line("bart:green", "bart", "Green", "", [5, 2]),
    line("caltrain", "caltrain", "Caltrain", "#15171c", [0, 1]),
  ],
  stations: [
    station("san-francisco", "caltrain", "San Francisco", [-122.3948, 37.7764]),
    station("millbrae", "caltrain", "Millbrae", [-122.3868, 37.5999], ["bart"]),
    station("bart:shared", "bart", "San Leandro BART", [-122.16, 37.72]),
    station("bart:san-bruno-bart", "bart", "San Bruno BART", [-122.416, 37.638]),
    station("bart:millbrae-bart", "bart", "Millbrae BART", [-122.3867, 37.6003], ["caltrain"]),
    station("bart:berryessa", "bart", "Berryessa Station", [-121.87, 37.37]),
    station("bart:loose", "bart", "Nowhere", [-122, 37]),
  ],
  interchanges: {}, empty: [], spacing: {},
};

describe("paneUrl", () => {
  it("names each station's file by system and slug", () => {
    expect(paneUrl({ id: "millbrae", system: "caltrain" })).toBe("/stations/pane/caltrain/millbrae.json");
    expect(paneUrl({ id: "bart:embarcadero-bart", system: "bart" })).toBe("/stations/pane/bart/embarcadero-bart.json");
  });
  it("gives every station of this week's data an address of its own, with nothing to escape", () => {
    const urls = pageNetwork().stations.map(paneUrl);
    expect(new Set(urls).size).toBe(urls.length);
    for (const u of urls) expect(u).toMatch(/^\/stations\/pane\/[a-z]+\/[a-z0-9_-]+\.json$/i);
  });
});

describe("paneFile", () => {
  it("says what the station is and where", () => {
    expect(paneFile(net, "bart:millbrae-bart")).toMatchObject({ id: "bart:millbrae-bart", system: "bart", name: "Millbrae", href: "/map/lines/?stop=bart:millbrae-bart", at: [-122.3867, 37.6003] });
  });
  it("tags a Caltrain station by zone, service and where to change", () => {
    expect(paneFile(net, "millbrae")!.tags).toEqual(["Zone 2", "Express stop", "Change for BART"]);
  });
  it("has Stanford, which only the schedule knows, where it is and without service", () => {
    const f = paneFile(net, "stanford")!, s = STATIONS.find((x) => x.id === "stanford")!;
    expect(f.tags).toContain("No regular service");
    expect(f.at).toEqual([s.lon, s.lat]);
    expect(f.near).toEqual([]);
    expect(f.empty!.nb.title).toBe("No regular service");
  });
  it("tags another system's station by its lines", () => {
    expect(paneFile(net, "bart:shared")!.tags[0]).toBe("2 lines");
    expect(paneFile(net, "bart:shared")!.lines.map((l) => l.label)).toEqual(["Green", "Red"]);
    expect(paneFile(net, "bart:shared")!.lines[1]).toEqual({ label: "Red", said: "BART Red line", color: "#ff0000", ends: "San Leandro to Millbrae" });
    expect(paneFile(net, "bart:berryessa")!.tags).toEqual(["1 line"]);
  });
  it("counts no lines for a stop on none", () => {
    expect(paneFile(net, "bart:loose")).toMatchObject({ tags: [], lines: [] });
  });
  it("lists the nearest station of each system a rider can change to", () => {
    expect(paneFile(net, "millbrae")!.near).toEqual([{ id: "bart:millbrae-bart", system: "bart", name: "Millbrae", lines: ["Red", "Yellow"] }]);
    expect(paneFile(net, "bart:millbrae-bart")!.near).toEqual([{ id: "millbrae", system: "caltrain", name: "Millbrae", lines: [] }]);
  });
  it("gives Caltrain its routes and the board's empty words, and others neither", () => {
    const f = paneFile(net, "millbrae")!;
    expect(f.empty!.nb.title).toMatch(/northbound/i);
    expect(f.routesNote).toMatch(/^Routes that stop within 350 m/);
    for (const k of ["routes", "routesNote", "empty"]) expect(paneFile(net, "bart:shared")).not.toHaveProperty(k);
  });
  it("leaves out a route card whose system a rider can already press", () => {
    expect(routeCards("millbrae").cards.some((c) => c.name.startsWith("BART"))).toBe(true);
    const names = paneFile(net, "millbrae")!.routes!.map((r) => r.name);
    expect(names.some((n) => n.startsWith("BART"))).toBe(false);
    expect(names.length).toBeGreaterThan(0);
  });
  it("has the photo chosen for a station with what its credit needs, and none for the others", () => {
    expect(paneFile(net, "millbrae")!.photo).toEqual({
      src: "/stations/photos/caltrain-millbrae.webp", alt: expect.stringContaining("Millbrae"), by: "4300streetcar", year: 2026,
      licence: "CC BY 4.0", licenceUrl: "https://creativecommons.org/licenses/by/4.0", page: expect.stringMatching(/^https:\/\/commons\.wikimedia\.org\/wiki\/File:/),
    });
    expect(paneFile(net, "bart:san-bruno-bart")).not.toHaveProperty("photo");
  });
  it("has a station for every photo", () => {
    const week = pageNetwork();
    for (const id of Object.keys(photos)) expect(paneFile(week, id), id).toBeDefined();
  });
  it("has no file for an id that isn't a station", () => {
    expect(paneFile(net, "millbra")).toBeUndefined();
  });
  it("has one for every station on the page", () => {
    const real = pageNetwork();
    for (const s of real.stations) expect(paneFile(real, s.id), s.id).toMatchObject({ id: s.id, system: s.system });
  });
});

describe("emptyBoard", () => {
  it("says the end of the line one way and the window the other", () => {
    expect(emptyBoard({ id: "san-francisco", name: "San Francisco" }, "nb").title).toBe("San Francisco is the end of the line northbound");
    expect(emptyBoard({ id: "san-francisco", name: "San Francisco" }, "sb").title).toBe("No southbound trains in the next 90 minutes");
  });
});
