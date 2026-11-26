// @vitest-environment jsdom
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { ConnectionDeparture, ConnectionsView } from "@caltrip/data/live/browser";
import { ConnectionsLive } from "./ConnectionsLive";

const NOW = Date.parse("2026-11-26T18:30:00-08:00");
const at = (min: number) => new Date(NOW + min * 60_000).toISOString();
const dep = (min: number, o: Partial<ConnectionDeparture> = {}): ConnectionDeparture => ({ line: "bart:red", lineName: "Red", color: "#ff0000", destination: "Richmond", at: at(min), source: "estimated", provenance: "live", ...o });
const view = (o: Partial<ConnectionsView> = {}): ConnectionsView => ({
  asOf: at(0), stale: false, source: "511", station: "millbrae",
  systems: [{ system: "bart", station: "bart:millbrae-bart", name: "Millbrae BART", feed: "bart", stale: false, asOf: at(0), departures: [dep(11), dep(4, { line: "bart:yellow", lineName: "Yellow", color: "#ffff33", destination: "Antioch" }), dep(19), dep(7), dep(30)] }],
  ...o,
});
const doc = (p: Parameters<typeof ConnectionsLive>[0]) => new DOMParser().parseFromString(`<body>${renderToString(createElement(ConnectionsLive, p))}</body>`, "text/html");
const rows = (d: Document) => [...d.querySelectorAll("[data-conn-row]")].map((r) => r.textContent?.replace(/\s+/g, " ").trim());

describe("the Area sheet's connecting departures", () => {
  it("up to four rows in time order, each with its line's name, destination, time and minutes", () => {
    const d = doc({ view: view(), status: "live", now: NOW });
    const r = rows(d);
    expect(r).toHaveLength(4);
    expect(r[0]).toContain("Yellow");
    expect(r[0]).toContain("Antioch");
    expect(r[0]).toContain("6:34");
    expect(r[0]).toContain("in 4 min");
    expect(r.map((x) => /in (\d+) min/.exec(x!)?.[1])).toEqual(["4", "7", "11", "19"]);
    expect(d.querySelector("h4")?.textContent).toBe("BART · Millbrae");
  });
  it("the minutes are whole and never negative: a departure 20 s ago reads now", () => {
    const d = doc({ view: view({ systems: [{ ...view().systems[0], departures: [dep(-20 / 60), dep(1.4)] }] }), status: "live", now: NOW });
    expect(rows(d)[0]).toContain("now");
    expect(rows(d)[0]).not.toContain("-");
    expect(rows(d)[1]).toContain("in 1 min");
  });
  it("one source line per system", () => {
    expect(doc({ view: view(), status: "live", now: NOW }).querySelector("[data-conn-source]")?.textContent).toBe("Estimated from BART's stop times");
    const vta = view({ systems: [{ system: "vta", station: "vta:x", name: "Mountain View", feed: "511", stale: false, asOf: at(0), departures: [dep(3, { source: "live" })] }] });
    expect(doc({ view: vta, status: "live", now: NOW }).querySelector("[data-conn-source]")?.textContent).toBe("Live from 511");
    const ferry = view({ systems: [{ system: "ferry", station: "ferry:x", name: "Pier", feed: "511", stale: false, asOf: null, departures: [dep(3, { source: "timetable" })] }] });
    expect(doc({ view: ferry, status: "live", now: NOW }).querySelector("[data-conn-source]")?.textContent).toBe("From the timetable");
  });
  it("a timetable row among live ones carries the word", () => {
    const mixed = view({ systems: [{ system: "rail", station: "rail:x", name: "San Jose", feed: "511", stale: false, asOf: at(0), departures: [dep(3, { source: "live" }), dep(9, { source: "timetable" })] }] });
    const r = rows(doc({ view: mixed, status: "live", now: NOW }));
    expect(r[0]).not.toContain("timetable");
    expect(r[1]).toContain("timetable");
  });
  it("a silent BART says No live times right now", () => {
    const silent = view({ systems: [{ ...view().systems[0], stale: true, departures: [], note: "No live times right now" }] });
    const d = doc({ view: silent, status: "live", now: NOW });
    expect(rows(d)).toHaveLength(0);
    expect(d.body.textContent).toContain("No live times right now");
  });
  it("a replay says it is illustrative", () => {
    const r = view({ source: "replay", systems: [{ ...view().systems[0], departures: [dep(4, { provenance: "illustrative" })] }] });
    expect(doc({ view: r, status: "live", now: NOW }).querySelector("[data-conn-source]")?.textContent).toBe("Estimated from BART's stop times, replayed (illustrative)");
  });
  it("nothing for a station with no connecting systems", () => {
    expect(renderToString(createElement(ConnectionsLive, { view: view({ systems: [] }), status: "live", now: NOW }))).toBe("");
  });
  it("before the view, a skeleton of two rows per system it connects to", () => {
    const d = doc({ view: null, status: "connecting", now: NOW, expected: ["bart", "vta"] });
    expect(d.querySelectorAll("[aria-busy=true]").length).toBe(2);
  });
  it("without the service, each system it connects to says No live times right now", () => {
    const d = doc({ view: null, status: "fallback", now: NOW, expected: ["bart"] });
    expect(d.body.textContent).toContain("BART");
    expect(d.body.textContent).toContain("No live times right now");
  });
});
