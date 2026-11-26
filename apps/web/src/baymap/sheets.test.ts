// @vitest-environment jsdom
import { createElement, type ReactElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { createCorridor } from "../map/corridor";
import type { NetworkSystemStatus, NetworkVehicle } from "@caltrip/data/live/browser";
import type { MapVehicle } from "../map/model";
import { mapStations } from "../map/server";
import { AreaSheet, BaySheet, PickedCard } from "./sheets";
import { interchanges } from "./server";
import { defaults, type SystemsOn } from "./systems";

const corridor = createCorridor(mapStations());
const NOW = Date.parse("2026-11-24T17:57:00-08:00");
const base: MapVehicle = { train: 150, lat: 0, lon: 0, between: ["hillsdale", "belmont"], fraction: 0.4, asOf: new Date(NOW - 40_000).toISOString(), provenance: "live", service: "local", direction: "sb", boarding: false };
const TRAINS: MapVehicle[] = [
  { ...base, train: 522, service: "express", between: ["palo-alto", "mountain-view"], fraction: 0.5 },
  base,
  { ...base, train: 427, service: "limited", direction: "nb", between: ["san-mateo", "burlingame"], fraction: 0.2, provenance: "schedule" },
];
const allOff: SystemsOn = { caltrain: false, bart: false, vta: false, muni: false, ferry: false, rail: false };
const doc = (el: ReactElement) => new DOMParser().parseFromString(`<body>${renderToString(el)}</body>`, "text/html");
const bay = (over: Partial<Parameters<typeof BaySheet>[0]> = {}) =>
  doc(createElement(BaySheet, { systems: defaults(), onSystem: () => {}, empty: [], trains: TRAINS, picked: { kind: "none" }, onPick: () => {}, stations: corridor.stations, interchanges: interchanges(), corridor, now: NOW, ...over }));

describe("the Bay sheet", () => {
  it("lists every train as a button that says where it is, in line order", () => {
    const buttons = [...bay().querySelectorAll("[data-trains] button")];
    expect(buttons).toHaveLength(3);
    expect(buttons[0].querySelector("[data-said]")?.textContent).toBe("Northbound Limited 427, between San Mateo and Burlingame, from the timetable");
    expect(buttons[1].querySelector("[data-said]")?.textContent).toBe("Southbound Local 150, between Hillsdale and Belmont, reported 40 seconds ago");
    expect(buttons.every((b) => b.getAttribute("aria-pressed") === "false")).toBe(true);
  });
  it("marks the picked train's button and shows its card with a Ride link and a close button", () => {
    const d = bay({ picked: { kind: "train", train: TRAINS[0] } });
    expect(d.querySelector("[data-trains] button[aria-pressed=true]")?.textContent).toContain("Express 522");
    expect(d.querySelector("a[href='/ride/522']")?.textContent).toBe("Ride the 522");
    expect([...d.querySelectorAll("button")].some((b) => b.textContent === "Stop following the 522")).toBe(true);
  });
  it("a pick that isn't running says so, with the same way out", () => {
    const d = bay({ picked: { kind: "missing", id: "9999" } });
    expect(d.body.textContent).toContain("Train 9999 isn't on the line right now");
    expect([...d.querySelectorAll("button")].some((b) => b.textContent === "Stop following the 9999")).toBe(true);
  });
  it("ferries and regional rail are off, and a system missing from the data is disabled", () => {
    const d = bay({ empty: ["rail"] });
    const sw = (name: string) => [...d.querySelectorAll("button[role=switch]")].find((b) => b.textContent?.startsWith(name)) as HTMLButtonElement;
    expect(sw("Caltrain").getAttribute("aria-checked")).toBe("true");
    expect(sw("Ferries").getAttribute("aria-checked")).toBe("false");
    expect(sw("Regional rail").hasAttribute("disabled")).toBe(true);
    expect(sw("Regional rail").textContent).toContain("Not in this week's data");
    expect(sw("BART").textContent).toContain("No live data right now");
    expect(sw("Caltrain").textContent).toContain("3 trains");
  });
  it("each system's row says its trains and where their places come from", () => {
    const status = [
      { system: "caltrain", feed: "511", positions: "reported", asOf: null, stale: false, vehicles: 7 },
      { system: "bart", feed: "bart", positions: "estimated", asOf: null, stale: false, vehicles: 38 },
      { system: "vta", feed: "511", positions: "reported", asOf: null, stale: true, vehicles: 0 },
    ] as NetworkSystemStatus[];
    const d = bay({ status });
    const sw = (name: string) => [...d.querySelectorAll("button[role=switch]")].find((b) => b.textContent?.startsWith(name)) as HTMLButtonElement;
    expect(sw("BART").textContent).toContain("38 trains · estimated from BART's stop times");
    expect(sw("VTA").textContent).toContain("No live data right now");
    expect(sw("Muni").textContent).toContain("No live data right now");
    expect(sw("Caltrain").textContent).toContain("3 trains · positions from 511 · 1 from the timetable");
  });
  it("the train key says where each kind of place comes from", () => {
    const key = [...bay().querySelectorAll("section[aria-label='Train key'] li")].map((l) => l.textContent).join(" | ");
    expect(key).toContain("Reported by 511");
    expect(key).toContain("BART's or 511's");
    expect(key).toContain("From the timetable");
  });
  it("the train key and the station key are two separate regions", () => {
    const names = [...bay().querySelectorAll("section[aria-label]")].map((s) => s.getAttribute("aria-label"));
    expect(names).toEqual(expect.arrayContaining(["Train key", "Station key"]));
  });
  it("Express stops say Express in words, and places to change name their systems", () => {
    const row = (id: string) => bay().querySelector(`a[href='/map/${id}/']`)!;
    expect(row("palo-alto").textContent).toContain("Express");
    expect(row("hayward-park").textContent).not.toContain("Express");
    expect(row("millbrae").textContent).toContain("BART");
    expect(bay().querySelectorAll("[data-stations] a")).toHaveLength(30);
  });
  it("with one system on, its line names are listed", () => {
    const d = bay({ systems: { ...allOff, bart: true }, soloLines: [{ name: "Blue", color: "#0099cc" }, { name: "Red", color: "#ff0000" }] });
    expect([...d.querySelectorAll("ul[aria-label='BART lines'] li")].map((l) => l.textContent)).toEqual(["Blue", "Red"]);
  });
  it("with no trains, says so", () => {
    expect(bay({ trains: [] }).querySelector("[data-trains]")?.textContent).toContain("No Caltrain trains on the line right now");
  });
});

describe("the picked train's card", () => {
  it("says where it is, how that is known, and its next stop", () => {
    const d = doc(createElement(PickedCard, { picked: { kind: "train", train: base }, corridor, now: NOW, onClose: () => {}, next: { station: "Belmont", at: "6:02 PM", delayMinutes: 3, source: "live from 511" } }));
    expect(d.body.textContent).toContain("between Hillsdale and Belmont");
    expect(d.body.textContent).toContain("reported 40 seconds ago");
    expect(d.body.textContent).toContain("Next stop Belmont");
    expect(d.body.textContent).toContain("3 min late");
  });
  it("says a train running early is early, not minus late", () => {
    const d = doc(createElement(PickedCard, { picked: { kind: "train", train: base }, corridor, now: NOW, onClose: () => {}, next: { station: "Belmont", at: "6:02 PM", delayMinutes: -1, source: "live from 511" } }));
    expect(d.body.textContent).toContain("1 min early");
    expect(d.body.textContent).not.toContain("late");
  });
  it("another system's train: one line, one close button, no link", () => {
    const v = { id: "bart:1", system: "bart", line: "bart:yellow", alongM: 1, asOf: new Date(NOW).toISOString(), source: "estimated", destination: "Antioch", provenance: "live" } as NetworkVehicle;
    const d = doc(createElement(PickedCard, { picked: { kind: "other", vehicle: v }, corridor, now: NOW, onClose: () => {}, feedOf: () => "bart" }));
    expect(d.body.textContent).toContain("BART to Antioch · estimated from BART's stop times");
    expect(d.querySelectorAll("a")).toHaveLength(0);
    expect([...d.querySelectorAll("button")].map((b) => b.textContent)).toEqual(["Stop following this train"]);
  });
  it("under reduced motion the picked card says Following", () => {
    const d = doc(createElement(PickedCard, { picked: { kind: "train", train: base }, corridor, now: NOW, onClose: () => {}, reduced: true }));
    expect(d.querySelector("h3")?.textContent).toBe("Following Southbound Local");
    const v = { id: "bart:1", system: "bart", line: "bart:yellow", alongM: 1, asOf: new Date(NOW).toISOString(), source: "estimated", provenance: "live" } as NetworkVehicle;
    expect(doc(createElement(PickedCard, { picked: { kind: "other", vehicle: v }, corridor, now: NOW, onClose: () => {}, reduced: true })).querySelector("h3")?.textContent).toBe("Following a BART train");
  });
  it("is nothing when nothing is picked", () => {
    expect(renderToString(createElement(PickedCard, { picked: { kind: "none" }, corridor, now: NOW, onClose: () => {} }))).toBe("");
  });
});

describe("the Area sheet", () => {
  const st = corridor.station("millbrae")!;
  const area = doc(createElement(AreaSheet, { station: st, systems: ["bart"], trains: TRAINS, picked: { kind: "none" }, onPick: () => {}, board: [], connections: [], notices: [], corridor, now: NOW }));
  it("names the systems a rider can change to here, with their state in words", () => {
    expect(area.querySelector("[data-connecting]")?.textContent).toContain("BART");
  });
  it("without live departures, each connecting system says No live times right now", () => {
    expect(area.querySelector("[data-connecting]")?.textContent).toContain("No live times right now");
  });
  it("fills the live slot with the connecting systems' departures, the plain list kept for no script", () => {
    const d = doc(createElement(AreaSheet, { station: st, systems: ["bart"], trains: TRAINS, picked: { kind: "none" }, onPick: () => {}, board: [], connections: [], notices: [], corridor, now: NOW, live: createElement("p", { "data-live": "" }, "BART · Millbrae") }));
    expect(d.querySelector("[data-connecting] .ct-js-only [data-live]")).not.toBeNull();
    expect(d.querySelector("[data-connecting] ul.ct-nojs-only")?.textContent).toContain("Live departures need script");
  });
  it("links to the platforms and the station page", () => {
    expect(area.querySelector("a[href='/map/millbrae/platforms/']")).not.toBeNull();
    expect(area.querySelector("a[href='/stations/millbrae']")).not.toBeNull();
  });
});
