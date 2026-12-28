// @vitest-environment jsdom
// The wording is checked on a small network of the test's own: the weekly refresh of packages/data's network.json may
// change any stop count or transfer. What must hold for every system is checked on that file, against the file itself.
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { byKeyName } from "../network";
import { pageNetwork, type PageLine, type PageNetwork, type PageStation } from "../server";
import { SystemStations, type SystemStationsProps } from "./SystemStations";

const N = pageNetwork();
const line = (system: PageLine["system"], name: string, stops: number[]): PageLine =>
  ({ id: `${system}:${name.toLowerCase()}`, system, name, color: "", shape: [], side: 0, slot: 0, facing: 1, lengthM: 0, stops });
const station = (system: PageStation["system"], name: string, on: number[], change: PageStation["change"] = []): PageStation =>
  ({ id: name, system, name, at: [-122.4, 37.8], rank: 2, on: on.map((i) => [i, 0]), change });
/** Five Muni lines out of the key's order and two BART ones; station 0 is on every Muni line, 1 on N alone. */
const SMALL: PageNetwork = {
  about: N.about, interchanges: {}, empty: [], spacing: {},
  lines: [line("muni", "N", [0, 1]), line("muni", "J", [2, 0]), line("muni", "M", [0]), line("muni", "K", [0]), line("muni", "L", [0]), line("bart", "Red", [3]), line("bart", "Yellow", [3])],
  stations: [station("muni", "Embarcadero BART", [0, 1, 2, 3, 4], ["bart", "ferry"]), station("muni", "Ocean Beach", [0]), station("muni", "Balboa Park", [1]), station("bart", "Millbrae BART", [5, 6], ["caltrain"])],
};
const doc = (system: SystemStationsProps["system"], network = N, onStop: SystemStationsProps["onStop"] = vi.fn()) =>
  new DOMParser().parseFromString(renderToStaticMarkup(<SystemStations system={system} network={network} onStop={onStop} />), "text/html");
const summaries = (d: Document) => [...d.querySelectorAll("summary")].map((x) => x.textContent);
const names = (group: Element) => [...group.querySelectorAll("li button")].map((b) => b.querySelectorAll(":scope > span")[1].firstElementChild!.textContent);

describe("the stations of the one system on", () => {
  it("lists a system by line in the key's order, each line's stops in the order it runs", () => {
    const d = doc("muni", SMALL);
    expect(d.querySelector("h3")!.textContent).toBe("Muni Metro stations");
    expect(summaries(d)).toEqual(["J2 stops", "K1 stops", "L1 stops", "M1 stops", "N2 stops"]);
    expect(names(d.querySelector("details")!)).toEqual(["Balboa Park", "Embarcadero BART"]);
  });
  it("a station says the other lines that stop there and the systems to change to, in words", () => {
    const d = doc("muni", SMALL);
    const row = d.querySelectorAll("details")[0].querySelectorAll("li button")[1];
    expect(row.textContent).toBe("Embarcadero BART, Also K, L, M and N · Change for BART, Ferries");
    expect([...row.querySelectorAll("[data-arc]")].map((a) => a.getAttribute("data-arc"))).toEqual(["bart", "ferry"]);
    expect(row.getAttribute("type")).toBe("button");
    // A stop on one line with nothing to change to says only its name.
    expect([...d.querySelectorAll("li button")].map((b) => b.textContent)).toContain("Ocean Beach");
    expect(doc("bart", SMALL).querySelector("li button")!.textContent).toBe("Millbrae BART, Also Yellow · Change for Caltrain");
  });
  it("without a map to move, the same rows are words, not buttons", () => {
    const d = new DOMParser().parseFromString(renderToStaticMarkup(<SystemStations system="muni" network={SMALL} />), "text/html");
    expect(d.querySelectorAll("button")).toHaveLength(0);
    expect(d.body.textContent).not.toContain("Choose a station");
    const rows = (x: Document) => [...x.querySelectorAll("li")].map((li) => li.textContent);
    expect(rows(d)).toEqual(rows(doc("muni", SMALL)));
    expect(rows(d)[1]).toBe("Embarcadero BART, Also K, L, M and N · Change for BART, Ferries");
  });
  it("works for every system in this week's network, and Caltrain has no list here", () => {
    for (const system of ["bart", "vta", "muni", "ferry", "rail"] as const) {
      const d = doc(system), lines = N.lines.filter((l) => l.system === system).sort(byKeyName);
      expect(summaries(d), system).toEqual(lines.map((l) => `${l.name}${l.stops.length} stops`));
      expect([...d.querySelectorAll("details")].map(names), system).toEqual(lines.map((l) => l.stops.map((i) => N.stations[i].name)));
    }
  });
});
