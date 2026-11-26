// @vitest-environment jsdom
import { createElement, type ReactElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { createCorridor } from "../map/corridor";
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
    expect(sw("BART").textContent).toContain("Trains appear when live data is connected");
    expect(sw("Caltrain").textContent).toContain("3 trains");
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
  it("links to the platforms and the station page", () => {
    expect(area.querySelector("a[href='/map/millbrae/platforms/']")).not.toBeNull();
    expect(area.querySelector("a[href='/stations/millbrae']")).not.toBeNull();
  });
});
