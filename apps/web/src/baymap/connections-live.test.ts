// @vitest-environment jsdom
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { ConnectionDeparture, ConnectionsView } from "@caltrip/data/live/browser";
import { ConnectionsLive } from "./ConnectionsLive";
import { ChangeHere, type ChangeSystem } from "./pane/ChangeHere";

const NOW = Date.parse("2026-11-26T18:30:00-08:00");
const at = (min: number) => new Date(NOW + min * 60_000).toISOString();
const dep = (min: number, o: Partial<ConnectionDeparture> = {}): ConnectionDeparture => ({ line: "bart:red", lineName: "Red", color: "#ff0000", destination: "Richmond", at: at(min), source: "estimated", provenance: "live", ...o });
const view = (o: Partial<ConnectionsView> = {}): ConnectionsView => ({
  asOf: at(0), stale: false, source: "511", station: "millbrae",
  systems: [{ system: "bart", station: "bart:millbrae-bart", name: "Millbrae BART", feed: "bart", stale: false, asOf: at(-0.5), departures: [dep(11), dep(4, { line: "bart:yellow", lineName: "Yellow", color: "#ffff33", destination: "Antioch" }), dep(19), dep(7), dep(30)] }],
  ...o,
});
const doc = (p: Parameters<typeof ConnectionsLive>[0]) => new DOMParser().parseFromString(`<body>${renderToString(createElement(ConnectionsLive, p))}</body>`, "text/html");
const rows = (d: Document) => [...d.querySelectorAll("[data-change-row]")].map((r) => r.textContent?.replace(/\s+/g, " ").trim());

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
    expect(d.querySelector("h4")?.textContent).toBe("BART");
    expect(d.querySelector("ul")?.getAttribute("aria-label")).toBe("BART, next departures");
  });
  it("the minutes are whole and never negative: a departure 20 s ago reads now", () => {
    const d = doc({ view: view({ systems: [{ ...view().systems[0], departures: [dep(-20 / 60), dep(1.4)] }] }), status: "live", now: NOW });
    expect(rows(d)[0]).toContain("now");
    expect(rows(d)[0]).not.toContain("-");
    expect(rows(d)[1]).toContain("in 1 min");
  });
  it("one source line per system, saying how old its times are", () => {
    expect(doc({ view: view(), status: "live", now: NOW }).querySelector("[data-change-source]")?.textContent).toBe("Estimated from BART's stop times, 30 seconds ago");
    const vta = view({ systems: [{ system: "vta", station: "vta:x", name: "Mountain View", feed: "511", stale: false, asOf: at(-12 / 60), departures: [dep(3, { source: "live" })] }] });
    expect(doc({ view: vta, status: "live", now: NOW }).querySelector("[data-change-source]")?.textContent).toBe("Live from 511, 12 seconds ago");
    const fresh = view({ systems: [{ ...vta.systems[0], asOf: at(0) }] });
    expect(doc({ view: fresh, status: "live", now: NOW }).querySelector("[data-change-source]")?.textContent).toBe("Live from 511, just now");
    const ferry = view({ systems: [{ system: "ferry", station: "ferry:x", name: "Pier", feed: "511", stale: false, asOf: null, departures: [dep(3, { source: "timetable" })] }] });
    expect(doc({ view: ferry, status: "live", now: NOW }).querySelector("[data-change-source]")?.textContent).toBe("From the timetable");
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
    expect(doc({ view: r, status: "live", now: NOW }).querySelector("[data-change-source]")?.textContent).toBe("Estimated from BART's stop times, 30 seconds ago, replayed (illustrative)");
  });
  it("nothing for a station with no connecting systems", () => {
    expect(renderToString(createElement(ConnectionsLive, { view: view({ systems: [] }), status: "live", now: NOW }))).toBe("");
  });
  it("before the view, each system it connects to says it is getting its times, over a skeleton", () => {
    const d = doc({ view: null, status: "connecting", now: NOW, expected: ["bart", "vta"] });
    expect(d.querySelectorAll("[aria-busy=true]").length).toBe(2);
    expect([...d.querySelectorAll("[data-change-source]")].map((p) => p.textContent)).toEqual(["Getting BART's times", "Getting VTA light rail's times"]);
  });
  it("without the service, each system it connects to says No live times right now", () => {
    const d = doc({ view: null, status: "fallback", now: NOW, expected: ["bart"] });
    expect(d.querySelector("h4")?.textContent).toBe("BART");
    expect(d.querySelector("[data-change-source]")?.textContent).toBe("No live times right now");
  });
  it("a line's dot is its own colour; a line with none takes its system's", () => {
    const d = doc({ view: view({ systems: [{ ...view().systems[0], departures: [dep(4), dep(9, { color: "" })] }] }), status: "live", now: NOW });
    const dots = [...d.querySelectorAll<HTMLElement>("[data-change-row] [data-line-dot]")].map((x) => x.style.background);
    expect(dots[0]).toMatch(/^(#ff0000|rgb\(255, 0, 0\))$/);
    expect(dots[1]).toBe("var(--ct-system-bart)");
  });
});

const ROW = { line: "Yellow", color: "#ffff33", to: "Antioch", at: "18:02", minutes: 5 };
const six = [0, 1, 2, 3, 4, 5].map((k) => ({ ...ROW, at: `18:0${k + 2}`, minutes: k + 5 }));
const changeHere = (systems: ChangeSystem[]) => new DOMParser().parseFromString(`<body>${renderToString(createElement(ChangeHere, { systems }))}</body>`, "text/html").body.innerHTML;

describe("Change here", () => {
  it("Change here shows four rows a system at most and one source line each", () => {
    const html = changeHere([{ id: "bart", name: "BART", source: "Estimated from BART's stop times, 30 seconds ago", rows: six }]);
    expect(html.match(/data-change-row/g)).toHaveLength(4);
    expect(html.match(/Estimated from BART's stop times/g)).toHaveLength(1);
  });
  it("a row: the line by name after its dot, where it goes, the time, the minutes", () => {
    const d = new DOMParser().parseFromString(changeHere([{ id: "bart", name: "BART", source: "Live from 511", rows: [ROW, { ...ROW, minutes: 0 }, { ...ROW, minutes: null }] }]), "text/html");
    const r = [...d.querySelectorAll("[data-change-row]")];
    expect(r[0].querySelector("[data-line-dot]")?.getAttribute("aria-hidden")).toBe("true");
    expect(r[0].textContent?.replace(/\s+/g, " ").trim()).toMatch(/^Yellow to Antioch 6:02 ?PM in 5 min$/);
    expect(r[1].textContent).toMatch(/now$/);
    expect(r[2].textContent).not.toMatch(/min|now/);
  });
  it("the source line's first words are its strong part", () => {
    const d = new DOMParser().parseFromString(changeHere([{ id: "rail", name: "Regional rail", source: "From the timetable: ACE and Capitol Corridor", rows: [] }]), "text/html");
    expect(d.querySelector("[data-change-source] strong")?.textContent).toBe("From the timetable");
    expect(d.querySelector("[data-change-source]")?.textContent).toBe("From the timetable: ACE and Capitol Corridor");
  });
});
