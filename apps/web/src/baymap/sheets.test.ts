// @vitest-environment jsdom
import { createElement, type ReactElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { createCorridor } from "../map/corridor";
import type { NetworkSystemStatus, NetworkVehicle } from "@caltrip/data/live/browser";
import type { MapDeparture, MapVehicle } from "../map/model";
import { gtfsConnections } from "../map/connections";
import { mapStations } from "../map/server";
import { AreaSheet, areaHeader, timetablesOf } from "./area";
import { BaySheet, bayHeader } from "./bay";
import { Glance } from "./pane/Glance";
import { nextStopOf, PickedCard, type NextStop } from "./pane/Picked";
import type { Timetable } from "./timetable";
import type { Picked } from "./selection";
import { interchanges, systemOperators } from "./server";
import type { Heard } from "../lib/heard";
import { defaults, type SystemsOn } from "./systems";
import { caltrainNext, type CardParts } from "./TrainCard";
import { HHMM } from "./words";

const corridor = createCorridor(mapStations());
const NOW = Date.parse("2026-11-24T17:57:00-08:00");
const base: MapVehicle = { train: 150, lat: 0, lon: 0, between: ["hillsdale", "belmont"], fraction: 0.4, asOf: new Date(NOW - 40_000).toISOString(), provenance: "live", service: "local", direction: "sb", boarding: false };
const TRAINS: MapVehicle[] = [
  { ...base, train: 522, service: "express", between: ["palo-alto", "mountain-view"], fraction: 0.5 },
  base,
  { ...base, train: 427, service: "limited", direction: "nb", between: ["san-mateo", "burlingame"], fraction: 0.2, provenance: "schedule" },
];
/** Every train placed by the timetable: none from 511. */
const TIMETABLE_TRAINS: MapVehicle[] = TRAINS.map((t) => ({ ...t, provenance: "schedule" }));
/** Each system's 511 operator ids, from the committed network file. */
const OPERATORS = systemOperators();
const allOff: SystemsOn = { caltrain: false, bart: false, vta: false, muni: false, ferry: false, rail: false };
const only = (id: keyof SystemsOn): SystemsOn => ({ ...allOff, [id]: true });
const doc = (el: ReactElement) => new DOMParser().parseFromString(`<body>${renderToString(el)}</body>`, "text/html");
type BayProps = Parameters<typeof BaySheet>[0];
const bayEl = (over: Partial<BayProps> = {}) =>
  createElement(BaySheet, { systems: defaults(), onSystem: () => {}, onUsual: () => {}, empty: [], lines: {}, trains: TRAINS, picked: { kind: "none" }, onPick: () => {}, stations: corridor.stations, interchanges: interchanges(), corridor, now: NOW, ...over });
/** The Bay pane as static markup, to read its order. */
const bay = (over: Partial<BayProps> = {}) => renderToString(bayEl(over));
/** The Bay pane as a document, to query. */
const bayDoc = (over: Partial<BayProps> = {}) => doc(bayEl(over));
/** A system's plain key (the list readers without script get), by its name, and its last line. */
/** A system's part of the Key (the owner's review, 2026-12-15: one key, under the cards). */
const plainKey = (d: Document, name: string) => [...d.querySelectorAll("[data-key] [data-key-system] h5")].find((h) => h.textContent === name)!.parentElement!;
const lastPlain = (d: Document, name: string) => plainKey(d, name).lastElementChild!.textContent;
const standing = (id: string) => ({ between: [id, id] as [string, string], fraction: 0 });
const train = (n: number): Picked => ({ kind: "train", train: TRAINS.find((t) => t.train === n) ?? { ...base, train: n } });
const sb = (n: number, id: string): MapVehicle => ({ ...base, train: n, direction: "sb", ...standing(id) });
const nb = (n: number, id: string): MapVehicle => ({ ...base, train: n, direction: "nb", ...standing(id) });
const NEXT: NextStop = { station: "Palo Alto", at: "17:59", delayMinutes: 0, source: "live", detail: "Expected time from the train's own report.", asOf: new Date(NOW - 40_000).toISOString() };
const glance = (over: Partial<Parameters<typeof Glance>[0]> = {}) => renderToString(createElement(Glance, { picked: { kind: "none" }, corridor, now: NOW, trains: TRAINS.length, clock: NOW, ...over }));
const picked = (over: Partial<Parameters<typeof PickedCard>[0]> = {}) => renderToString(createElement(PickedCard, { picked: train(522), corridor, now: NOW, onClose: () => {}, next: NEXT, ...over }));
/** The names of a pick's close marks (the owner's review, 2026-12-15: a cross, named for a screen reader). */
const closes = (d: ParentNode) => [...d.querySelectorAll("button[data-close]")].map((b) => b.getAttribute("aria-label"));
const text = (html: string) => doc(createElement("div", { dangerouslySetInnerHTML: { __html: html } })).body.textContent ?? "";

describe("the Bay pane, to the design", () => {
  it("the Bay pane runs: picked, on the map, trains now with the link to Lines, stations (WP32, board 27)", () => {
    const html = bay({ picked: train(522) });
    const at = (s: string) => html.indexOf(s);
    expect(at("The train you picked")).toBeGreaterThan(-1);
    expect(at("The train you picked")).toBeLessThan(at(">On the map<"));
    expect(at(">On the map<")).toBeLessThan(at("Caltrain trains now"));
    expect(at("Caltrain trains now")).toBeLessThan(at("Every line, stop by stop"));
    expect(at("Every line, stop by stop")).toBeLessThan(at("Stations, San Francisco to Gilroy"));
  });
  it("trains are grouped Southbound then Northbound, each in line order", () => {
    const html = bay({ trains: [nb(151, "menlo-park"), sb(150, "hillsdale"), sb(522, "redwood-city")] });
    expect(html.indexOf(">Southbound<")).toBeLessThan(html.indexOf(">Northbound<"));
    expect(html.indexOf('data-train-row="150"')).toBeLessThan(html.indexOf('data-train-row="522"'));
  });
  it("there is one key, about freshness, and no station key", () => {
    const html = bay({});
    expect(html).not.toContain("Station key");
    expect(html.match(/Report getting old/g)).toHaveLength(1);
    expect(html).not.toContain("The train you picked</"); // no picked item in the key
  });
  it("the glance says a gone train is gone", () => {
    expect(glance({ picked: { kind: "missing", id: "9999" } })).toContain("Train 9999 isn’t on the line right now");
  });
  it("the picked card leaves a place for the timeliness block", () => {
    const html = picked({ timeliness: "BLOCK" });
    expect(html.indexOf("Next stop")).toBeLessThan(html.indexOf("BLOCK"));
    expect(html.indexOf("BLOCK")).toBeLessThan(html.indexOf("Ride the"));
    // The close mark sits in the card's top corner, after its head (the owner's review, 2026-12-15).
    expect(html.indexOf("Stop following")).toBeLessThan(html.indexOf("Next stop"));
  });
});

describe("the Bay sheet", () => {
  it("lists every train as a button that says where it is, Southbound then Northbound, in line order", () => {
    const buttons = [...bayDoc().querySelectorAll("[data-trains] button")];
    expect(buttons.map((b) => b.getAttribute("data-train-row"))).toEqual(["150", "522", "427"]);
    expect(buttons[0].querySelector("[data-said]")?.textContent).toBe("Southbound Local 150, between Hillsdale and Belmont, reported 40 seconds ago");
    expect(buttons[2].querySelector("[data-said]")?.textContent).toBe("Northbound Limited 427, between San Mateo and Burlingame, from the timetable");
    expect(buttons.every((b) => b.getAttribute("aria-pressed") === "false")).toBe(true);
  });
  it("each group is a level-4 heading over its own list", () => {
    const groups = [...bayDoc().querySelectorAll("[data-trains] h4")].map((h) => [h.textContent, h.nextElementSibling?.querySelectorAll("button").length]);
    expect(groups).toEqual([["Southbound towards San Jose", 2], ["Northbound towards San Francisco", 1]]);
  });
  it("a row shows where the train is, its service and how its place is known, and hides the repeat from a screen reader", () => {
    const row = bayDoc().querySelector("[data-train-row='150']")!;
    const shown = row.querySelector(":scope > [aria-hidden='true']:last-child");
    expect(shown?.textContent).toBe("Between Hillsdale and BelmontLocal · reported 40 seconds ago");
  });
  it("marks the picked train's button and shows its card with a Ride link and a close button", () => {
    const d = bayDoc({ picked: { kind: "train", train: TRAINS[0] } });
    expect(d.querySelector("[data-trains] button[aria-pressed=true]")?.textContent).toContain("Express 522");
    expect(d.querySelector("a[href='/ride/522']")?.textContent).toBe("Ride the 522");
    expect(closes(d)).toEqual(["Stop following train 522"]);
  });
  it("a pick that isn't running says so, with the same way out", () => {
    const d = bayDoc({ picked: { kind: "missing", id: "9999" } });
    expect(d.body.textContent).toContain("Train 9999 isn’t on the line right now");
    expect(closes(d)).toEqual(["Stop following train 9999"]);
  });
  it("a system switched on out of view says so on its card, with a button that shows it; not while it is off", () => {
    const d = bayDoc({ systems: { ...defaults(), ferry: true }, offScreen: ["ferry", "rail"], onShow: () => {} });
    const card = (id: string) => d.querySelector(`[data-system-card='${id}']`)!;
    expect(card("ferry").textContent).toContain("Off screen");
    expect([...card("ferry").querySelectorAll("button")].map((b) => b.textContent)).toContain("Show it");
    // Regional rail is off: no way to a system that isn't drawn.
    expect(card("rail").textContent).not.toContain("Off screen");
    expect(d.body.textContent!.match(/Show it/g)).toHaveLength(1);
    expect(bayDoc({ systems: { ...defaults(), ferry: true } }).body.textContent).not.toContain("Off screen");
  });
  it("ferries and regional rail are off, and a system missing from the data is disabled", () => {
    const d = bayDoc({ empty: ["rail"] });
    const card = (id: string) => d.querySelector(`[data-system-card='${id}']`)!;
    const sw = (id: string) => card(id).querySelector("button[role=switch]") as HTMLButtonElement;
    expect(sw("caltrain").getAttribute("aria-checked")).toBe("true");
    expect(sw("ferry").getAttribute("aria-checked")).toBe("false");
    // Off, a system counts its lines (WP32) where the ferries named their operators; this fixture gives them none.
    expect(card("ferry").querySelector("[data-head]")!.textContent).toBe("Ferries, Off");
    expect(sw("rail").hasAttribute("disabled")).toBe(true);
    expect(card("rail").getAttribute("data-missing")).toBe("true");
    expect(card("rail").textContent).toContain("Not in this week’s data");
    expect(card("bart").textContent).toContain("No live data right now");
    expect(card("caltrain").textContent).toContain("3 trains");
  });
  it("each system's card says its trains and where their places come from", () => {
    const status = [
      { system: "caltrain", feed: "511", positions: "reported", asOf: null, stale: false, vehicles: 7 },
      { system: "bart", feed: "bart", positions: "estimated", asOf: null, stale: false, vehicles: 38 },
      { system: "vta", feed: "511", positions: "reported", asOf: null, stale: true, vehicles: 0 },
    ] as NetworkSystemStatus[];
    const d = bayDoc({ status });
    const head = (id: string) => d.querySelector(`[data-system-card='${id}'] [data-head]`)!.textContent;
    expect(head("bart")).toBe("BART, 38 trains · estimated from BART’s stop times");
    expect(head("vta")).toContain("No live data right now");
    expect(head("muni")).toContain("No live data right now");
    expect(head("caltrain")).toContain("3 trains · positions from 511 · 1 from the timetable");
  });
  it("the way back shows only when the set isn't the usual one", () => {
    expect(bay({ systems: defaults() })).not.toContain("Show the usual systems");
    for (const systems of [only("bart"), allOff, { ...defaults(), ferry: true }]) {
      const d = bayDoc({ systems, traffic: createElement("div", { "data-roads": "" }) });
      const back = [...d.querySelectorAll("section[aria-labelledby='bay-systems'] button")].filter((b) => b.textContent === "Show the usual systems");
      expect(back).toHaveLength(1);
      expect(back[0].getAttribute("type")).toBe("button");
      // After the cards and the status line, before Roads.
      const roads = d.querySelector("[data-roads]")!;
      expect(back[0].compareDocumentPosition(roads) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(d.querySelector("[data-system-card='rail']")!.compareDocumentPosition(back[0]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
  });
  it("one status line under the cards, there from the first render, says when one system or none is on", () => {
    const status = (systems: SystemsOn) => {
      const found = [...bayDoc({ systems }).querySelectorAll("section[aria-labelledby='bay-systems'] [role='status']")];
      expect(found).toHaveLength(1);
      return found[0].textContent;
    };
    expect(status(defaults())).toBe("");
    expect(status({ ...defaults(), ferry: true })).toBe("");
    expect(status(only("bart"))).toBe("Only BART is on, so each of its lines is drawn in its own colour. Switch another system on and each system goes back to one colour.");
    expect(status(allOff)).toBe("Every system is off. The map shows streets and water only.");
    const d = bayDoc({ systems: only("bart") });
    const line = d.querySelector("section[aria-labelledby='bay-systems'] [role='status']")!;
    expect(d.querySelector("[data-system-card='rail']")!.compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // It speaks of the switches, which need script: it sits in their group, shown wherever script runs, from the first render.
    expect(line.closest(".ct-js-only")?.getAttribute("role")).toBe("group");
  });
  it("a quiet ferry card gives the next sailing on the line's clock, by the timetable, while it is still ahead", () => {
    const status = [{ system: "ferry", feed: "511", positions: "reported", asOf: new Date(NOW).toISOString(), stale: false, vehicles: 0, nextAt: "2026-11-25T14:25:00Z" }] as NetworkSystemStatus[];
    const head = (now: number) => bayDoc({ systems: { ...defaults(), ferry: true }, status, now }).querySelector("[data-system-card='ferry'] [data-head]")!.textContent;
    expect(head(NOW)).toBe("Ferries, On · no positions from 511 right now. Next sailing 6:25 AM, by the timetable");
    // The view held past its sailing (the stream down overnight): the page's clock says it has gone.
    expect(head(Date.parse("2026-11-25T14:30:00Z"))).toBe("Ferries, On · no positions from 511 right now");
  });
  it("On the map has six switches named for their systems, then Roads", () => {
    const html = bay({});
    for (const n of ["Caltrain", "BART", "VTA light rail", "Muni Metro", "Ferries", "Regional rail"]) expect(html).toContain(`${n} on the map`);
    expect(html.indexOf("Rail and ferries")).toBeLessThan(html.indexOf(">Roads<"));
  });
  it("the cards are closed at first, the switches need script, and the Key lists the usual systems' marks without it", () => {
    const d = bayDoc({ traffic: createElement("div", { "data-roads": "" }) });
    const sec = d.querySelector("section[aria-labelledby='bay-systems']")!;
    expect(sec.classList.contains("ct-js-only")).toBe(false);
    const heading = d.getElementById("bay-systems")!;
    expect([heading.tagName, heading.textContent, heading.getAttribute("tabindex")]).toEqual(["H3", "On the map", "-1"]);
    // Before the line switches' chunk no card has chips, so none has a disclosure yet (Caltrain, one line, never has).
    expect(sec.querySelectorAll("[data-system-card] button[aria-expanded]")).toHaveLength(0);
    expect(sec.querySelectorAll("[data-system-card] [data-chips]")).toHaveLength(0);
    expect(sec.querySelector("[data-system-card]")!.closest(".ct-js-only")).not.toBeNull();
    expect(sec.querySelector("[data-roads]")!.closest(".ct-js-only")).not.toBeNull();
    // The Key is one group, outside the cards' group, not hidden without script: the usual four, in the cards' order.
    const keys = sec.querySelector("[data-key]")!;
    expect(keys.closest(".ct-js-only")).toBeNull();
    expect([keys.getAttribute("role"), d.getElementById(keys.getAttribute("aria-labelledby")!)!.textContent]).toEqual(["group", "Key"]);
    expect(sec.querySelector("[data-system-card]")!.closest("[data-key]")).toBeNull();
    const plain = [...keys.querySelectorAll("[data-key-system]")].filter((k) => !k.classList.contains("ct-js-only"));
    expect(plain.map((k) => k.querySelector("h5")!.textContent)).toEqual(["Caltrain", "BART", "VTA light rail", "Muni Metro"]);
    expect(keys.textContent).toContain("Change here, to several");
    expect(keys.textContent).toContain("Change for Caltrain at Millbrae");
    expect(keys.textContent).toContain("Change for Caltrain at San Francisco, 22nd Street and Bayshore");
    // In line order, San Francisco to Gilroy, from the data.
    expect(keys.textContent).toContain("Change for Caltrain at Mountain View, San Jose Diridon and Tamien");
    // Regional rail is off: with script it isn't keyed, and without it isn't one of the usual four.
    expect(keys.textContent).not.toContain("Change for Caltrain at Santa Clara and San Jose Diridon");
    // No network view here: no key claims a figure of 511's or BART's.
    expect(keys.textContent).not.toContain("BART’s stop times");
  });
  // The owner's review, 2026-12-15: one Key for every system, outside the cards, following the switches.
  it("the Key follows the switches: the systems on, in the cards' order; with none on, a sentence says so", () => {
    const withScript = (systems: SystemsOn) => {
      const keys = bayDoc({ systems }).querySelector("[data-key]")!;
      return {
        names: [...keys.querySelectorAll("[data-key-system]")].filter((k) => !k.classList.contains("ct-nojs-only")).map((k) => k.querySelector("h5")!.textContent),
        none: keys.querySelector("[data-key-none]")?.textContent ?? null,
      };
    };
    expect(withScript(defaults())).toEqual({ names: ["Caltrain", "BART", "VTA light rail", "Muni Metro"], none: null });
    expect(withScript({ ...defaults(), ferry: true, rail: true }).names).toEqual(["Caltrain", "BART", "VTA light rail", "Muni Metro", "Ferries", "Regional rail"]);
    expect(withScript(only("bart")).names).toEqual(["BART"]);
    expect(withScript(allOff)).toEqual({ names: [], none: "No system is on the map, so there are no marks to explain. Switch one on above to see its key here." });
    // The sentence is the script's: without it the usual four are listed.
    expect(bayDoc({ systems: allOff }).querySelector("[data-key-none]")!.classList.contains("ct-js-only")).toBe(true);
  });
  it("no card holds a key: an opened card would hold only its chips, and the marks are in the Key", () => {
    const d = bayDoc({ systems: { ...defaults(), ferry: true, rail: true } });
    expect(d.querySelectorAll("[data-system-card] :is(h5, h6, ul, [role=region])")).toHaveLength(0);
    const bart = plainKey(d, "BART");
    expect([...bart.querySelectorAll("h6")].map((h) => h.textContent)).toEqual(["Trains", "Stations"]);
    expect(plainKey(d, "Caltrain").textContent).toContain("Express stop");
    expect(plainKey(d, "Ferries").querySelector("h6")!.textContent).toBe("Boats");
  });
  it("the train key says how fresh each place is, in time, and nothing about services", () => {
    const key = [...bayDoc().querySelectorAll("section[aria-label='Train key, every system'] li")].map((l) => l.textContent);
    expect(key).toEqual([
      "Just reportedin the last 90 seconds",
      "Report getting oldthe halo widens with its age, to 3 minutes",
      "Estimated from stop times",
      "From the timetableno report yet",
    ]);
  });
  it("the train key is the one key region, under the trains", () => {
    const d = bayDoc();
    expect([...d.querySelectorAll("section[aria-label]")].map((s) => s.getAttribute("aria-label"))).not.toContain("Station key");
    expect(d.querySelector("[data-trains] section[aria-label='Train key, every system']")).not.toBeNull();
  });
  it("Express stops say Express in words, and places to change name their systems", () => {
    const d = bayDoc();
    const row = (id: string) => d.querySelector(`a[href='/map/${id}/']`)!;
    expect(row("palo-alto").textContent).toMatch(/express/i);
    expect(row("hayward-park").textContent).not.toMatch(/express/i);
    expect(row("millbrae").textContent).toContain("Change for BART");
    expect(row("san-jose-diridon").textContent).toContain("VTA light rail");
    expect(d.querySelectorAll("[data-stations] a")).toHaveLength(30);
  });
  it("Stanford is listed between Palo Alto and California Avenue, muted and not a link", () => {
    const items = [...bayDoc().querySelectorAll("[data-stations] li")];
    const i = items.findIndex((li) => li.textContent?.startsWith("Stanford"));
    expect(items[i - 1].textContent).toContain("Palo Alto");
    expect(items[i + 1].textContent).toContain("California Avenue");
    expect(items[i].querySelector("a")).toBeNull();
    expect(items[i].textContent).toContain("Event days only");
  });
  it("the stations list says where the station marks are explained", () => {
    expect(bayDoc().querySelector("[data-stations]")?.textContent).toContain("What each station mark means is in the Key, under On the map.");
  });
  it("with a row from the service, each key's last line is the service's figure", () => {
    // Without one, the card's key claims no 511 figure (systemKeys.test.tsx) and the plain key says what needs script.
    const status = [
      { system: "caltrain", feed: "511", positions: "reported", asOf: null, stale: false, vehicles: 7, everySeconds: 60 },
      { system: "bart", feed: "bart", positions: "estimated", asOf: null, stale: false, vehicles: 38, everySeconds: 30 },
    ] as NetworkSystemStatus[];
    const live = bayDoc({ status });
    expect(lastPlain(live, "Caltrain")).toBe("Positions from 511, about every minute");
    expect(lastPlain(live, "BART")).toBe("BART’s stop times, about every 30 seconds");
  });
  // #219: the positions line and Caltrain's key read one interval, the row's; the view's own field only without one.
  it("the positions line and Caltrain's key give the same interval, from Caltrain's row", () => {
    const status = [{ system: "caltrain", feed: "511", positions: "reported", asOf: null, stale: false, vehicles: 2, everySeconds: 169 }] as NetworkSystemStatus[];
    const d = bayDoc({ status, everySeconds: 60, heard: "answered", positionsHeard: "answered" });
    expect(d.querySelector("[data-trains]")!.textContent).toContain("from 511, which reports them about every 3 minutes");
    expect(lastPlain(d, "Caltrain")).toBe("Positions from 511, about every 3 minutes");
    expect(bayDoc({ everySeconds: 60 }).querySelector("[data-trains]")!.textContent).toContain("which reports them about every minute");
    // Without either, words true for any number of keys.
    expect(bayDoc({}).querySelector("[data-trains]")!.textContent).toContain("which reports them every minute or so, and sometimes less often");
  });
  it("without script, each key ends by saying live positions need script, never with a claim about live data", () => {
    const d = bayDoc({ trains: [], timetable: "loading", heard: "waiting" });
    expect(lastPlain(d, "Caltrain")).toBe("Live positions need script. The timetable has every train.");
    expect(plainKey(d, "Caltrain").querySelector("a[href='/timetable']")?.textContent).toBe("timetable");
    // The timetable is Caltrain's: another system's key doesn't point to it.
    for (const name of ["BART", "VTA light rail", "Muni Metro"]) expect(lastPlain(d, name), name).toBe("Live positions need script.");
    // Even with no live service at all.
    expect(lastPlain(bayDoc({ trains: [], timetable: "loading" }), "BART")).toBe("Live positions need script.");
  });
  it("each system's key lists its lines by name", () => {
    const d = bayDoc({ systems: { ...allOff, bart: true }, lines: { bart: [{ id: "bart:blue", name: "Blue", color: "#0099cc" }, { id: "bart:red", name: "Red", color: "#ff0000" }] } });
    expect([...d.querySelectorAll("ul[aria-label='BART lines'] li")].map((l) => l.textContent)).toEqual(["Blue", "Red"]);
  });
  it("with no trains, says so", () => {
    expect(bayDoc({ trains: [] }).querySelector("[data-trains]")?.textContent).toContain("No Caltrain trains are on the line right now.");
  });
  it("with Caltrain off, says where to switch it on, and keeps the key", () => {
    const d = bayDoc({ systems: { ...defaults(), caltrain: false } });
    expect(d.querySelector("[data-trains]")?.textContent).toContain("Caltrain is switched off. Switch it on under On the map to see its trains here and on the map.");
    expect(d.querySelectorAll("[data-trains] button")).toHaveLength(0);
    expect(d.querySelector("[data-trains] section[aria-label='Train key, every system']")).not.toBeNull();
  });
});

describe("before anything has loaded, and without script", () => {
  // What the island renders on the server, and until the timetable and the network view arrive: no trains yet, the
  // timetable on its way, the stream still connecting.
  const first = { trains: [] as MapVehicle[], timetable: "loading" as const, heard: "waiting" as const };
  const ABSENT = ["No Caltrain trains", "0 trains", "No live data right now"];
  const st = corridor.station("millbrae")!;
  const areaFirst = (over: Partial<Parameters<typeof AreaSheet>[0]> = {}) => createElement(AreaSheet, {
    station: st, systems: ["bart"], operators: OPERATORS, trains: [], picked: { kind: "none" }, onPick: () => {}, board: null, connections: [], notices: [], corridor, now: NOW, timetable: "loading", systemsOn: defaults(), empty: [], onSystem: () => {}, onUsual: () => {}, ...over,
  });
  it("the server's Bay and Area panes say what is on its way, never that something is absent", () => {
    const html = [bay(first), renderToString(areaFirst())];
    for (const h of html) for (const absent of ABSENT) expect(h, absent).not.toContain(absent);
    const d = bayDoc(first);
    expect(d.querySelector("[data-trains]")?.textContent).toContain("Loading the timetable…");
    expect(d.querySelector("[data-trains]")?.textContent).toContain("Train positions need script. The timetable has every train.");
    const near = doc(areaFirst()).querySelector("[aria-labelledby=area-near]")!.textContent;
    expect(near).toContain("Loading the timetable…");
    expect(near).not.toContain("No Caltrain trains between the next stations right now.");
  });
  it("while the trains list waits for the timetable, no line says where its places come from", () => {
    // "511 has none right now" (lib/positions.ts) is about trains the list doesn't show yet.
    expect(bayDoc(first).querySelector("[data-trains]")?.textContent).not.toContain("511 has none right now");
    expect(bayDoc({ trains: TRAINS, timetable: "loading" }).querySelector("[data-trains]")?.textContent).toContain("2 of 3 positions are from 511");
  });
  it("Caltrain's card says the timetable is loading, not a count of no trains", () => {
    const head = (over: Partial<BayProps>) => bayDoc(over).querySelector("[data-system-card='caltrain'] [data-head]")!.textContent;
    expect(head(first)).toBe("Caltrain, Loading the timetable…");
    // Trains the network view placed before the timetable came are counted as ever.
    expect(head({ ...first, trains: TRAINS })).toContain("3 trains");
    // Once the timetable is here, none is a count again.
    expect(head({ trains: [] })).toContain("0 trains");
  });
  it("with the stream connecting, BART's, VTA's and Muni's cards say they are getting live data", () => {
    const d = bayDoc({ heard: "waiting" });
    for (const id of ["bart", "vta", "muni"]) expect(d.querySelector(`[data-system-card='${id}'] [data-head]`)!.textContent, id).toMatch(/, Getting live data…$/);
    // No key, with script or without, says a system has no live data while the stream is connecting.
    expect(d.body.textContent).not.toContain("No live data right now");
  });
  // #240: a stream that hasn't answered in 3 s, or failed once before its first view, isn't one that answered.
  it("with a stream that hasn't answered, the cards say live data hasn't reached the page, never that there is none", () => {
    const d = bayDoc({ heard: "unheard" });
    for (const id of ["bart", "vta", "muni"]) expect(d.querySelector(`[data-system-card='${id}'] [data-head]`)!.textContent, id).toMatch(/, Live data hasn’t reached the page yet$/);
    expect(d.body.textContent).not.toContain("No live data right now");
    // The same row-less cards once it has answered: the feed has none.
    expect(bayDoc({ heard: "answered" }).querySelector("[data-system-card='bart'] [data-head]")!.textContent).toBe("BART, No live data right now");
  });
  // #234: a view far behind the page's clock is set aside; the island hands the sheet no rows and timetable trains.
  it("with the view set aside for its age, the cards and the positions line say it is old, and no row says reported", () => {
    const d = bayDoc({ trains: TIMETABLE_TRAINS, heard: "old", positionsHeard: "old" });
    for (const id of ["bart", "vta", "muni"]) expect(d.querySelector(`[data-system-card='${id}'] [data-head]`)!.textContent, id).toMatch(/, Live data is more than 10 minutes old$/);
    expect(d.querySelector("[data-trains]")!.textContent).toContain("Train positions are estimated from the published timetable; 511's last report is more than 10 minutes old, so it isn't used.");
    expect([...d.querySelectorAll("[data-trains] button[data-train-row]")].some((b) => /\breported\b/.test(b.textContent ?? ""))).toBe(false);
    expect(d.body.textContent).not.toContain("No live data right now");
  });
  it("the trains' positions line says 511 has none only once 511 has answered (#240)", () => {
    const line = (heard: Heard | undefined) => bayDoc({ trains: TIMETABLE_TRAINS, heard, positionsHeard: heard }).querySelector("[data-trains]")!.textContent;
    expect(line("answered")).toContain("Train positions are estimated from the published timetable; 511 has none right now.");
    for (const h of ["waiting", "unheard"] as const) {
      expect(line(h), h).toContain("Train positions are estimated from the published timetable; live positions from 511 haven't reached the page yet.");
      expect(line(h), h).not.toContain("511 has none");
    }
    expect(line("none")).toContain("Train positions are estimated from the published timetable.");
    expect(line("none")).not.toContain("511 has none");
  });
  it("once the stream has answered without a row for BART, BART says it has no live data", () => {
    const status = [{ system: "caltrain", feed: "511", positions: "reported", asOf: new Date(NOW).toISOString(), stale: false, vehicles: 3, everySeconds: 60 }] as NetworkSystemStatus[];
    const d = bayDoc({ status, heard: "answered" });
    expect(d.querySelector("[data-system-card='bart'] [data-head]")!.textContent).toBe("BART, No live data right now");
    expect(plainKey(d, "BART").textContent).toContain("No live data right now: its lines and stations show, and no trains.");
  });
  it("the Area's near list with Caltrain off says Caltrain is off, as the Bay's does", () => {
    const off = "Caltrain is switched off. Switch it on under On the map to see its trains here and on the map.";
    expect(doc(areaFirst({ trains: [], timetable: undefined, caltrainOn: false })).querySelector("[aria-labelledby=area-near]")!.textContent).toContain(off);
    expect(bayDoc({ systems: { ...defaults(), caltrain: false } }).querySelector("[data-trains]")!.textContent).toContain(off);
    // On, with the timetable in and nothing near: that, as before.
    expect(doc(areaFirst({ trains: [], timetable: undefined })).querySelector("[aria-labelledby=area-near]")!.textContent).toContain("No Caltrain trains between the next stations right now.");
  });
  it("a timetable that couldn't load says so where it would have been loading, with the timetable's link", () => {
    const failed = { trains: [] as MapVehicle[], timetable: "failed" as const };
    const trains = bayDoc(failed).querySelector("[data-trains]")!;
    expect(trains.textContent).toContain("The timetable couldn’t load here. Every train is on the Timetable page.");
    expect(trains.querySelector("a[href='/timetable']")).not.toBeNull();
    expect(trains.textContent).not.toContain("Loading the timetable…");
    const area = doc(areaFirst({ timetable: "failed" }));
    expect(area.querySelector("[aria-labelledby=area-caltrain]")!.textContent).toContain("The timetable couldn’t load here. Every train is on the Timetable page.");
    expect(area.querySelector("[aria-labelledby=area-near]")!.textContent).toContain("The timetable couldn’t load here. Every train is on the Timetable page.");
    expect(area.body.textContent).not.toContain("Loading the timetable…");
    expect(bayDoc(failed).querySelector("[data-system-card='caltrain'] [data-head]")!.textContent).toBe("Caltrain, The timetable couldn’t load here");
  });
});

describe("the picked train's card", () => {
  const card = (next: NextStop | null, over: Partial<Parameters<typeof PickedCard>[0]> = {}) => doc(createElement(PickedCard, { picked: { kind: "train", train: base }, corridor, now: NOW, onClose: () => {}, next, ...over }));
  const belmont = (delayMinutes: number): NextStop => ({ station: "Belmont", at: "18:02", delayMinutes, source: "live", detail: "Expected time from the train's own report.", asOf: new Date(NOW - 40_000).toISOString() });
  it("says where it is, how that is known, and its next stop", () => {
    const d = card(belmont(3));
    expect(d.body.textContent).toContain("Between Hillsdale and Belmont");
    expect(d.body.textContent).toContain("Reported 40 seconds ago");
    expect(d.body.textContent).toContain("Next stopBelmont");
    expect(d.querySelector("time")?.textContent).toBe("6:02 PM");
    expect(d.body.textContent).toContain("+3 minutes late");
    expect(d.body.textContent).toContain("Live from 511, updated 40 s ago. Expected time from the train's own report.");
  });
  it("says a train on time is on time", () => {
    expect(card(belmont(0)).body.textContent).toContain("On time");
  });
  it("says a train running early is early, not minus late", () => {
    const d = card(belmont(-1));
    expect(d.body.textContent).toContain("1 min early");
    expect(d.body.textContent).not.toContain("late");
  });
  it("its chip has no Signal ring, and its actions are the kit's buttons", () => {
    const d = card(belmont(0));
    expect(d.querySelector(".ct-signal")).toBeNull();
    expect(d.querySelector("a[href='/ride/150']")?.textContent).toBe("Ride the 150");
    // One button: the close mark, a cross with its name for a screen reader and no words shown.
    expect([...d.querySelectorAll("button")].map((b) => [b.getAttribute("aria-label"), b.textContent])).toEqual([["Stop following train 150", ""]]);
    expect(d.querySelector("button[data-close] svg")).not.toBeNull();
  });
  const lineOf = (id: string) => ({ "bart:green": { name: "Green", color: "#339933" }, "rail:cc": { name: "Capitol Corridor", color: "" } } as Record<string, { name: string; color: string }>)[id];
  const stationName = (id: string) => ({ "bart:union-city": "Union City", "bart:south-hayward": "South Hayward" } as Record<string, string>)[id];
  const GREEN = {
    id: "bart:2", system: "bart", line: "bart:green", alongM: 500, asOf: new Date(NOW - 20_000).toISOString(), source: "estimated", destination: "Daly City", provenance: "live",
    prev: { station: "bart:union-city", alongM: 0, at: "2026-11-24T17:55:00-08:00" }, next: { station: "bart:south-hayward", alongM: 900, at: "2026-11-24T17:59:00-08:00" },
  } as NetworkVehicle;
  const other = (v: NetworkVehicle, over: Partial<Parameters<typeof PickedCard>[0]> = {}) =>
    doc(createElement(PickedCard, { picked: { kind: "other", vehicle: v }, corridor, now: NOW, onClose: () => {}, feedOf: () => "bart", stationName, lineOf, ...over }));
  it("another system's train, as boards 27 and 31 draw it: its kind and line, where, how known with its mark, next stop, Stop following", () => {
    const d = other(GREEN);
    const card = d.querySelector("section[aria-label='The train you picked']")!;
    expect(card.querySelector("h3")?.textContent).toBe("BART · Green line to Daly City");
    // The kind tile in BART's colour, then a swatch in the line's own.
    expect(card.querySelector("[data-line-swatch]")?.getAttribute("style")).toContain("#339933");
    expect(card.textContent).toContain("Between Union City and South Hayward");
    expect(card.textContent).toContain("Estimated from BART’s stop times, 20 seconds ago");
    expect(card.querySelector("[data-state='estimated']")?.className).toMatch(/bart/);
    expect(card.textContent).toContain("Next stopSouth Hayward");
    expect(card.textContent).toMatch(/about\s*5:59 PM/);
    expect(card.querySelectorAll("a")).toHaveLength(0);
    expect(closes(card)).toEqual(["Stop following this train"]);
    // Its parts in the card's order, the close mark after the head.
    const html = card.innerHTML;
    expect(html.indexOf("Green line to Daly City")).toBeLessThan(html.indexOf("Stop following"));
    expect(html.indexOf("Stop following")).toBeLessThan(html.indexOf("Between Union City"));
    expect(html.indexOf("Between Union City")).toBeLessThan(html.indexOf("Estimated from"));
    expect(html.indexOf("Estimated from")).toBeLessThan(html.indexOf("Next stop"));
  });
  it("another system's card leaves out what the view doesn't give; a line with no colour takes its system's", () => {
    const d = other({ ...GREEN, prev: undefined, next: undefined, destination: undefined });
    expect(d.querySelector("h3")?.textContent).toBe("BART · Green line");
    expect(d.body.textContent).not.toContain("Between");
    expect(d.body.textContent).not.toContain("Next stop");
    const cc = other({ ...GREEN, system: "rail", line: "rail:cc", source: "timetable", destination: "Sacramento" }, { feedOf: () => "511" });
    expect(cc.querySelector("h3")?.textContent).toBe("Regional rail · Capitol Corridor to Sacramento");
    expect(cc.querySelector("[data-line-swatch]")?.getAttribute("style")).toContain("var(--ct-system-rail)");
    expect(cc.body.textContent).toContain("From the timetable");
    expect(cc.body.textContent).not.toContain("about");
    expect(other(GREEN, { lineOf: undefined }).querySelector("[data-line-swatch]")).toBeNull();
    // A line the data gives no name has no swatch: the title doesn't name it.
    const unnamed = other(GREEN, { lineOf: () => ({ name: "", color: "#339933" }) });
    expect(unnamed.querySelector("h3")?.textContent).toBe("BART to Daly City");
    expect(unnamed.querySelector("[data-line-swatch]")).toBeNull();
  });
  it("under reduced motion the picked card says Following", () => {
    const d = card(null, { reduced: true });
    expect(d.querySelector("h3")?.textContent).toBe("Following Southbound Local");
    expect(other(GREEN, { reduced: true }).querySelector("h3")?.textContent).toBe("Following BART · Green line to Daly City");
    // With neither line nor destination, the heading says it as a sentence: "Following a BART train".
    expect(other({ ...GREEN, destination: undefined }, { reduced: true, lineOf: undefined }).querySelector("h3")?.textContent).toBe("Following a BART train");
  });
  it("a picked ferry is a Ferry, in the card and its glance, and its button lets go of this boat", () => {
    const boat = { id: "ferry:SB:1", system: "ferry", line: "ferry:oa", alongM: 1, asOf: new Date(NOW).toISOString(), source: "reported", provenance: "live" } as NetworkVehicle;
    const card = (reduced: boolean) => doc(createElement(PickedCard, { picked: { kind: "other", vehicle: boat }, corridor, now: NOW, onClose: () => {}, reduced }));
    expect(card(false).querySelector("h3")?.textContent).toBe("Ferry");
    expect(card(true).querySelector("h3")?.textContent).toBe("Following a ferry");
    expect(closes(card(false))).toEqual(["Stop following this boat"]);
    expect(text(glance({ picked: { kind: "other", vehicle: boat } }))).toContain("Ferry");
    expect(text(glance({ picked: { kind: "other", vehicle: boat } }))).not.toContain("Ferries train");
  });
  it("a picked ferry that has left the view is a boat in the card and its glance; another system's, a train", () => {
    const gone = (id: string) => doc(createElement(PickedCard, { picked: { kind: "missing", id }, corridor, now: NOW, onClose: () => {} }));
    expect(gone("ferry:SB:1").body.textContent).toContain("That boat isn’t on the map right now.");
    expect(closes(gone("ferry:SB:1"))).toEqual(["Stop following this boat"]);
    expect(gone("bart:1").body.textContent).toContain("That train isn’t on the map right now.");
    expect(closes(gone("bart:1"))).toEqual(["Stop following this train"]);
    expect(text(glance({ picked: { kind: "missing", id: "ferry:SB:1" } }))).toContain("That boat isn’t on the map right now");
    expect(text(glance({ picked: { kind: "missing", id: "bart:1" } }))).toContain("That train isn’t on the map right now");
    expect(text(glance({ picked: { kind: "missing", id: "ferry:SB:1" } }))).not.toContain("train");
  });
  it("its next stop's time says where it came from, and never names 511 in the labelled scenario", () => {
    // The 150 between Hillsdale and Belmont, reported by 511, with no trip stream and no fixture delay.
    const t = { schedule: { train: () => ({ stops: [{ stationId: "hillsdale", departs: "17:58" }, { stationId: "belmont", arrives: "18:02", departs: "18:02" }] }) }, realtime: { trips: [] } } as unknown as Timetable;
    const scenario = nextStopOf(base, t, null, corridor, true)!;
    expect(scenario).toMatchObject({ station: "Belmont", at: "18:02", source: "schedule" });
    expect(scenario.detail).toBe("The published timetable's time for this stop.");
    expect(scenario.detail).not.toContain("511");
    expect(nextStopOf(base, t, null, corridor, false)!.detail).toBe("511 has no expected time for this train yet.");
    // Placed by the timetable: true whether it was never reported or its report was set aside for its age (#234).
    expect(nextStopOf({ ...base, provenance: "schedule" }, t, null, corridor, false)!.detail).toBe("No current report from this train.");
  });
  it("waiting at its first stop, the next is the stop after, on both cards; at its last there is none", () => {
    const t = { schedule: { train: () => ({ stops: [{ stationId: "san-francisco", departs: "20:55" }, { stationId: "22nd-street", arrives: "21:00", departs: "21:00" }] }) }, realtime: { trips: [] } } as unknown as Timetable;
    const origin: MapVehicle = { ...base, direction: "sb", between: ["san-francisco", "san-francisco"], fraction: 0, runEnd: { end: "origin", station: "san-francisco", leaves: "8:55 PM" } };
    const net = { id: String(base.train), system: "caltrain", line: "caltrain", alongM: 75, asOf: new Date(NOW).toISOString(), source: "reported", provenance: "live", next: { station: "san-francisco", alongM: 0, at: new Date(NOW).toISOString() } } as NetworkVehicle;
    const parts = { HHMM, timetableNext: (v: MapVehicle) => nextStopOf(v, t, null, corridor) } as unknown as CardParts;
    expect(nextStopOf(origin, t, null, corridor)).toMatchObject({ station: "22nd Street", at: "21:00" });
    expect(caltrainNext(origin, net, t, corridor, parts)).toMatchObject({ station: "22nd Street", at: "21:00", byTimetable: true });
    // Placed on its first stretch before its time: still the stop after, not the one after that.
    expect(nextStopOf({ ...origin, between: ["san-francisco", "22nd-street"], fraction: 0.02 }, t, null, corridor)).toMatchObject({ station: "22nd Street" });
    const last: MapVehicle = { ...origin, runEnd: { end: "terminus", station: "san-jose-diridon" } };
    expect(nextStopOf(last, t, null, corridor)).toBeNull();
    expect(caltrainNext(last, net, t, corridor, parts)).toBeNull();
  });
  it("is nothing when nothing is picked", () => {
    expect(renderToString(createElement(PickedCard, { picked: { kind: "none" }, corridor, now: NOW, onClose: () => {} }))).toBe("");
  });
});

describe("the glance", () => {
  const phrasing = (html: string) => !/<(div|p|h\d|a|ul|ol|li|section|button|nav|header|footer|label|input|select|textarea|details|table)\b/.test(html);
  const departure = { train: 523, service: "express", departs: "18:04", direction: "nb", destination: "San Francisco" } as MapDeparture;
  const bart = { id: "bart:1", system: "bart", line: "bart:yellow", alongM: 1, asOf: new Date(NOW).toISOString(), source: "estimated", destination: "Antioch", provenance: "live" } as NetworkVehicle;
  it("on the Bay with nothing picked: the title, then the count and the time", () => {
    const t = text(glance());
    expect(t).toMatch(/^Trains on the Bay now /);
    expect(t).toContain("3 Caltrain trains");
    expect(t).toContain("Tue, Nov 24 5:57 PM");
  });
  it("a picked train: its next stop and time, then its delay, direction and service, and how its place is known", () => {
    const t = text(glance({ picked: train(522), next: NEXT }));
    expect(t).toContain("Next stop Palo Alto");
    expect(t).toContain("5:59 PM");
    expect(t).toContain("On time");
    expect(t).toContain("Southbound Express");
    expect(t).toContain("reported 40 seconds ago");
  });
  it("a gone train: what happened and what to do", () => {
    const t = text(glance({ picked: { kind: "missing", id: "9999" } }));
    expect(t).toContain("Close its card in the sheet to stop following it");
    // Floating beside the desktop's column, the glance opens the panel.
    expect(text(glance({ picked: { kind: "missing", id: "9999" }, surface: "panel" }))).toContain("Close its card in the panel to stop following it");
  });
  it("snapped: the station, then its next Caltrain", () => {
    const t = text(glance({ station: corridor.station("millbrae"), departure }));
    expect(t).toMatch(/^Millbrae/);
    expect(t).toContain("Next Caltrain");
    expect(t).toContain("523");
    expect(t).toContain("6:04 PM");
    expect(t).toContain("to San Francisco");
  });
  it("snapped, before the board has loaded: loading, never 'no more departures'", () => {
    const t = text(glance({ station: corridor.station("millbrae"), clock: NOW }));
    expect(t).toContain("Loading the timetable…");
    expect(t).not.toContain("No more Caltrain departures");
  });
  it("a timetable that couldn't load: the glance and the Bay's header say the timetable failed, never loading for ever", () => {
    // #240: not "Train positions couldn't load", which the list beside it may contradict with 511's positions.
    const bay = text(glance({ clock: null, failed: true }));
    expect(bay).toContain("The timetable couldn’t load here");
    expect(bay).not.toContain("Train positions couldn’t load");
    expect(bay).not.toContain("Loading the timetable…");
    const snapped = text(glance({ station: corridor.station("millbrae"), clock: null, failed: true }));
    expect(snapped).toContain("The timetable couldn’t load here");
    expect(snapped).not.toContain("Loading the timetable…");
    const header = text(renderToString(createElement("div", null, bayHeader(null, true).meta)));
    expect(header).toBe("The timetable couldn’t load here. Every train is on the Timetable page.");
    expect(text(renderToString(createElement("div", null, bayHeader(null).meta)))).toContain("Loading the timetable…");
  });
  it("snapped, with a board that has nothing left: says so", () => {
    const t = text(glance({ station: corridor.station("millbrae"), departure: null }));
    expect(t).toContain("No more Caltrain departures in the next hour");
    expect(t).not.toContain("Loading");
  });
  it("with Caltrain switched off, says so in the pane's words instead of counting its trains", () => {
    const t = text(glance({ caltrainOn: false }));
    expect(t).toContain("Caltrain is switched off.");
    expect(t).not.toContain("Caltrain trains");
    expect(bayDoc({ systems: { ...defaults(), caltrain: false } }).querySelector("[data-trains]")?.textContent).toContain("Caltrain is switched off.");
  });
  it("another system's train: the card's title, then where it is and how that is known, in the card's words (board 27's glance)", () => {
    const t = text(glance({ picked: { kind: "other", vehicle: bart }, feedOf: () => "bart" }));
    expect(t).toContain("BART to Antioch");
    expect(t).toContain("Estimated from BART’s stop times");
    const green = { ...bart, line: "bart:green", destination: "Daly City", prev: { station: "bart:union-city", alongM: 0, at: "" }, next: { station: "bart:south-hayward", alongM: 9, at: "" } } as NetworkVehicle;
    const names: Record<string, string> = { "bart:union-city": "Union City", "bart:south-hayward": "South Hayward" };
    const g = text(glance({ picked: { kind: "other", vehicle: green }, feedOf: () => "bart", stationName: (id) => names[id], lineOf: (id) => (id === "bart:green" ? { name: "Green", color: "#339933" } : undefined) }));
    expect(g).toContain("BART · Green line to Daly City");
    expect(g).toContain("Between Union City and South Hayward · estimated from BART’s stop times");
  });
  it("names the region it opens, and is phrasing content only (it sits inside a button)", () => {
    for (const html of [
      glance(),
      glance({ picked: train(522), next: NEXT }),
      glance({ picked: { kind: "other", vehicle: bart }, feedOf: () => "bart" }),
      glance({ picked: { kind: "missing", id: "9999" } }),
      glance({ station: corridor.station("millbrae") }),
      glance({ station: corridor.station("millbrae"), departure }),
    ]) {
      expect(phrasing(html)).toBe(true);
    }
    expect(text(glance({ picked: train(522), next: NEXT }))).toMatch(/^Trains on the Bay now/);
  });
});

describe("the Area sheet", () => {
  const st = corridor.station("millbrae")!;
  type AreaProps = Parameters<typeof AreaSheet>[0];
  const areaEl = (over: Partial<AreaProps> = {}) =>
    createElement(AreaSheet, { station: st, systems: ["bart"], operators: OPERATORS, trains: TRAINS, picked: { kind: "none" }, onPick: () => {}, board: [], connections: [], notices: [], corridor, now: NOW, systemsOn: defaults(), empty: [], onSystem: () => {}, onUsual: () => {}, ...over });
  /** The Area pane as static markup, to read its order. */
  const area = (over: Partial<AreaProps> = {}) => renderToString(areaEl(over));
  const areaDoc = (over: Partial<AreaProps> = {}) => doc(areaEl(over));
  it("the Area pane runs in the design's order", () => {
    const html = area({});
    const order = ["Caltrain from here", "Change here", "Caltrain trains near Millbrae", "Buses and shuttles within 350 m", "Platforms and departures", "On the map"];
    const at = order.map((h) => html.indexOf(h));
    expect(at.every((i) => i > -1)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  });
  it("the header names the systems to change to in full", () => {
    expect(areaHeader(corridor.station("san-jose-diridon")!, ["vta", "rail"]).meta).toBe("Zone 4 · Express stop · Change for VTA light rail, ACE and Capitol Corridor");
  });
  it("each section is a level-3 heading, as the Bay pane's are", () => {
    const heads = [...areaDoc().querySelectorAll("h3")].map((h) => h.textContent);
    expect(heads).toEqual(["Caltrain from here", "Change here", "Caltrain trains near Millbrae", "Buses and shuttles within 350 m", "On the map"]);
  });
  it("On the map is the heading the Systems button moves focus to", () => {
    const h = areaDoc().querySelector("#area-systems");
    expect([h?.tagName, h?.textContent, h?.getAttribute("tabindex")]).toEqual(["H3", "On the map", "-1"]);
  });
  it("names the systems a rider can change to here, with their state in words", () => {
    expect(areaDoc().querySelector("[data-connecting] h4")?.textContent).toBe("BART");
  });
  it("without live departures, each connecting system says No live times right now", () => {
    expect(areaDoc().querySelector("[data-connecting] [data-change-source]")?.textContent).toBe("No live times right now");
  });
  it("fills the live slot with the connecting systems' departures, the plain list kept for no script", () => {
    const d = areaDoc({ live: { view: null, status: "connecting", now: NOW, expected: ["bart"] } });
    expect(d.querySelector("[data-connecting] .ct-js-only [data-change-source]")?.textContent).toBe("Getting BART’s times");
    expect(d.querySelector("[data-connecting] .ct-nojs-only [data-change-source]")?.textContent).toBe("Live departures need script");
  });
  const OP: Record<string, string> = { BART: "BA", VTA: "SC", Muni: "SF", ACE: "CE", "Capitol Corridor": "AM", SamTrans: "SM" };
  const card = (agency: string, kind: "rail" | "lightrail" | "bus", href?: string, operator: string | undefined = OP[agency]) => ({ agency, operator, name: `${agency} trains`, kind, summary: "", directions: [], href, provenance: "schedule" as const });
  it("a system without times links to its timetable, from its card's link, with script and without", () => {
    const d = areaDoc({ connections: [card("BART", "rail", "https://www.bart.gov/"), card("SamTrans", "bus", "http://www.samtrans.com")], live: { view: null, status: "fallback", now: NOW, expected: ["bart"] } });
    for (const where of [".ct-js-only", ".ct-nojs-only"]) {
      const a = d.querySelector(`[data-connecting] ${where} [data-change-quiet] a`);
      expect([a?.textContent, a?.getAttribute("href")]).toEqual(["BART timetable", "https://www.bart.gov/"]);
    }
  });
  it("each system's timetables come from its own cards, never made up", () => {
    const cards = [card("VTA", "lightrail", "https://www.vta.org/go/routes/green-line"), card("Capitol Corridor", "rail", "http://capitolcorridor.org/route_and_schedules"), card("ACE", "rail", "https://acerail.com/schedules/"), card("Muni", "lightrail"), card("VTA", "bus", "https://www.vta.org")];
    expect(timetablesOf(cards, ["vta", "rail", "muni"], OPERATORS)).toEqual({
      vta: [{ label: "VTA light rail timetable", href: "https://www.vta.org/go/routes/green-line" }],
      rail: [{ label: "Capitol Corridor timetable", href: "http://capitolcorridor.org/route_and_schedules" }, { label: "ACE timetable", href: "https://acerail.com/schedules/" }],
    });
    expect(timetablesOf(cards, ["bart"], OPERATORS)).toEqual({});
  });
  // #240: by 511's operator id, never by the agency's name.
  it("a card is matched to its system by 511's operator id, so a renamed agency keeps its timetable link", () => {
    const renamed = [card("San Francisco Bay Area Rapid Transit", "rail", "https://www.bart.gov/", "BA"), card("Santa Clara VTA", "lightrail", "https://www.vta.org", "SC")];
    expect(timetablesOf(renamed, ["bart", "vta"], OPERATORS)).toEqual({
      bart: [{ label: "BART timetable", href: "https://www.bart.gov/" }],
      vta: [{ label: "VTA light rail timetable", href: "https://www.vta.org" }],
    });
    // A rail card no system is read from (an agency 511 doesn't carry, or one without an id) isn't any system's,
    // where the name match once made every non-BART rail card regional rail's.
    const amtrak = [card("Amtrak", "rail", "https://www.amtrak.com", undefined), card("Somewhere Rail", "rail", "https://example.org", "ZZ")];
    expect(timetablesOf(amtrak, ["rail"], OPERATORS)).toEqual({});
  });
  it("the committed connection data gives every rail and light rail card an operator a system is read from", () => {
    const sys = (op: string) => Object.entries(OPERATORS).find(([id, ops]) => id !== "caltrain" && ops!.includes(op))?.[0];
    for (const st of corridor.stations) {
      for (const c of gtfsConnections(st.id)) if (c.kind !== "bus") expect(sys(c.operator!), `${st.id}: ${c.name}`).toBeDefined();
    }
  });
  it("a station with nothing to change to has no Change here", () => {
    expect(area({ systems: [] })).not.toContain("Change here");
  });
  it("Caltrain's departures say where their times come from", () => {
    const board: MapDeparture[] = [{ train: 523, service: "express", departs: "18:04", status: "scheduled", provenance: "schedule", direction: "nb", destination: "San Francisco" }];
    expect(areaDoc({ board }).querySelector("[aria-labelledby=area-caltrain]")?.textContent).toContain("From the published timetable.");
  });
  it("buses and shuttles are cards; a rail system is under Change here, not a card", () => {
    const d = areaDoc({ connections: [card("BART", "rail"), card("SamTrans", "bus")] });
    const cards = d.querySelector("[aria-labelledby=area-buses]")?.textContent ?? "";
    expect(cards).toContain("SamTrans trains");
    expect(cards).not.toContain("BART trains");
  });
  it("the bus cards say their times aren't shown", () => {
    expect(areaDoc().querySelector("[aria-labelledby=area-buses]")?.textContent).toContain("Bus times aren’t shown.");
  });
  it("each near train says its direction in its row, as the Bay's group headings do (boards 5 to 10)", () => {
    const d = areaDoc({ station: corridor.station("hillsdale")!, trains: [nb(149, "hillsdale"), sb(150, "hillsdale")] });
    const shown = (n: number) => d.querySelector(`[aria-labelledby=area-near] [data-train-row='${n}'] > [aria-hidden='true']:last-child`)?.textContent;
    expect(shown(149)).toBe("At HillsdaleNorthbound Local · reported 40 seconds ago");
    expect(shown(150)).toBe("At HillsdaleSouthbound Local · reported 40 seconds ago");
  });
  it("a bus card whose routes run on weekdays only says so, from the connection data (board 9)", () => {
    const bus = (name: string, days?: "daily" | "weekdays" | "weekends") => ({ ...card(name, "bus"), name, days });
    const d = areaDoc({ connections: [bus("Dumbarton Express", "weekdays"), bus("SamTrans buses", "daily"), bus("VTA buses"), bus("Community Shuttle", "weekends")] });
    const names = [...d.querySelectorAll("[aria-labelledby=area-buses] h4 [class*=titles] > :first-child")].map((h) => h.textContent);
    expect(names).toEqual(["Dumbarton Express, weekdays", "SamTrans buses", "VTA buses", "Community Shuttle, weekends"]);
  });
  it("links to the platforms and the station page, and along the line each way", () => {
    const d = areaDoc();
    expect(d.querySelector("a[href='/map/millbrae/platforms/']")?.textContent).toBe("Platforms and departures");
    expect(d.querySelector("a[href='/stations/millbrae']")?.textContent).toBe("Station page");
    const along = [...d.querySelectorAll("nav[aria-label='Along the line'] a")].map((a) => a.textContent);
    expect(along).toEqual(["Towards San Francisco: San Bruno", "Towards Gilroy: Broadway"]);
  });
});
