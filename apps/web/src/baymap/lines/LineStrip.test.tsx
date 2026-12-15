// @vitest-environment jsdom
// The strip's stops (WP31, item 3, board 26): the "Line" chooser grouped by system with a switched-off group disabled,
// Caltrain's stops the links to their Areas, another system's stops buttons that pick the station, its other lines as
// chips that show the same stop on that line with focus kept on it, quiet street stops folded, and the line following
// a pick. The rows' placing is ./strip.test.ts's.
import type { NetworkVehicle } from "@caltrip/data/live/browser";
import { SYSTEM_NAME } from "@caltrip/data/network";
import { act } from "preact/test-utils";
import { createElement } from "react";
import { createRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createCorridor } from "../../map/corridor";
import type { MapVehicle } from "../../map/model";
import { mapStations } from "../../map/server";
import { cardNote, LIVE_OLD, LIVE_UNHEARD } from "../cardWords";
import { netMarkState } from "../chips";
import { lineLabel } from "../lineLabel";
import { defaults, type SystemsOn } from "../systems";
import { NO_LIVE_DATA, otherTrainParts } from "../words";
import * as bayModule from "../bay";
import { kitOf, share, useShared, type LinesLive } from "./lines";
import { caltrainPlace, LIVE_OLD as STRIP_OLD, LIVE_UNHEARD as STRIP_UNHEARD, noTrains, OFF_SAID, silentRow, STANDING_SAID, Strip, stripState } from "./LineStrip";
import { diagramModel } from "./server";
import { rowOf, StationCard, stationFacts } from "./StationCard";

const model = diagramModel();
const ids = (line: string) => model.lines.find((l) => l.id === line)!.stops.map((s) => model.stations[s.station]!);

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
const live = (over: Partial<LinesLive> = {}): LinesLive => ({
  pick: null, stop: null, onPick: vi.fn(), onStop: vi.fn(), vehicles: [], caltrain: [], clock: () => 0, now: 0,
  heard: "answered", sheet: "half", onSheet: vi.fn(), wide: true, reduced: true, stations: [], interchanges: {},
  corridor: {} as LinesLive["corridor"], words: { systemName: SYSTEM_NAME } as LinesLive["words"], ...over,
});
function Host(p: { live: LinesLive; systems: SystemsOn; off?: ReadonlySet<string> }) {
  const s = useShared();
  return createElement(Strip, { model, live: p.live, kit: kitOf(bayModule), shared: s, systems: p.systems, off: p.off });
}
const show = (l: LinesLive, systems: SystemsOn = defaults(), off?: ReadonlySet<string>) => act(() => root.render(createElement(Host, { live: l, systems, off })));
const q = <E extends Element = HTMLElement>(sel: string) => host.querySelector<E>(sel);

beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  share({ line: null, ring: null, ringStop: null, from: null });
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe("the chooser", () => {
  it("is a real select labelled Line, every line grouped by system, Caltrain first and shown", async () => {
    await show(live());
    const select = q<HTMLSelectElement>("select")!;
    expect(q<HTMLLabelElement>('label[for="lines-line"]')!.textContent).toBe("Line");
    expect(select.id).toBe("lines-line");
    expect(select.value).toBe("caltrain");
    const groups = [...select.querySelectorAll("optgroup")];
    expect(groups[0]!.label).toBe(SYSTEM_NAME.caltrain);
    expect(select.querySelectorAll("option")).toHaveLength(model.lines.length);
    expect(q("h3")!.textContent).toBe("Caltrain");
  });
  it("keeps a switched-off system's group, disabled and saying so", async () => {
    await show(live(), { ...defaults(), bart: false });
    const bart = [...host.querySelectorAll("optgroup")].find((g) => g.label.startsWith(SYSTEM_NAME.bart))!;
    expect(bart.label).toBe(`${SYSTEM_NAME.bart} (switched off)`);
    expect(bart.disabled).toBe(true);
  });
  it("choosing a line shows its stops, in order", async () => {
    await show(live());
    const select = q<HTMLSelectElement>("select")!;
    await act(() => {
      select.value = "bart:yellow";
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(q("[data-strip]")!.getAttribute("data-strip")).toBe("bart:yellow");
    expect(q("h3")!.textContent).toBe("Yellow line");
    expect([...host.querySelectorAll("[data-stop-row]")].map((r) => r.getAttribute("data-stop-row"))).toEqual(ids("bart:yellow").map((s) => s.id));
  });
});

describe("the stops", () => {
  it("Caltrain's are the links to their Areas", async () => {
    await show(live());
    const rows = [...host.querySelectorAll<HTMLElement>("[data-stop-row]")];
    expect(rows.length).toBe(ids("caltrain").length);
    for (const r of rows) {
      expect(r.tagName).toBe("A");
      expect(r.getAttribute("href")).toBe(`/map/${r.getAttribute("data-stop-row")}/`);
    }
  });
  it("another system's are buttons that pick the station, pressed while it is picked", async () => {
    const st = ids("bart:yellow")[3]!;
    const l = live();
    share({ line: "bart:yellow" });
    await show(l);
    const row = q<HTMLButtonElement>(`[data-stop-row="${st.id}"]`)!;
    expect(row.tagName).toBe("BUTTON");
    expect(row.getAttribute("aria-pressed")).toBe("false");
    await act(() => row.click());
    expect(l.onStop).toHaveBeenCalledWith(st.id, st.name);
    await show(live({ stop: st.id, onStop: l.onStop }));
    expect(q(`[data-stop-row="${st.id}"]`)!.getAttribute("aria-pressed")).toBe("true");
    await act(() => q<HTMLButtonElement>(`[data-stop-row="${st.id}"]`)!.click());
    expect(l.onStop).toHaveBeenLastCalledWith(null, st.name);
  });
  it("a ferry terminal shows its shortened name and keeps its full name for a screen reader (the owner's review)", async () => {
    const line = model.lines.find((l) => l.system === "ferry" && l.stops.some((s) => model.stations[s.station]!.id === "ferry:7209"))!;
    share({ line: line.id });
    await show(live(), { ...defaults(), ferry: true });
    const row = q<HTMLButtonElement>('[data-stop-row="ferry:7209"]')!;
    // On screen "Oakland"; heard "Oakland Ferry Terminal".
    expect(row.querySelector('[aria-hidden="true"]:not([class*="mark"])')!.textContent).toBe("Oakland");
    expect(row.querySelector(".ct-sr")!.textContent).toBe("Oakland Ferry Terminal");
    // A name with nothing to drop is written once, as it is.
    const sausalito = model.lines.find((l) => l.system === "ferry" && l.stops.some((s) => model.stations[s.station]!.id === "ferry:43003"))!;
    share({ line: sausalito.id });
    await show(live(), { ...defaults(), ferry: true });
    const plain = q<HTMLButtonElement>('[data-stop-row="ferry:43003"]')!;
    expect(plain.textContent).toBe("Sausalito");
  });
  it("its other lines are chips that show the same stop on that line, focus kept on it", async () => {
    const both = ids("bart:yellow").find((s) => s.lines.includes("bart:red"))!;
    share({ line: "bart:yellow" });
    await show(live());
    const chip = [...host.querySelectorAll<HTMLButtonElement>(`[data-stop-row="${both.id}"] ~ [role="group"] button`)].find((b) => b.getAttribute("aria-label") === "Show this stop on the Red line")!;
    expect(chip).toBeTruthy();
    expect(chip.hasAttribute("aria-pressed")).toBe(false);
    await act(() => chip.click());
    expect(q("[data-strip]")!.getAttribute("data-strip")).toBe("bart:red");
    expect(document.activeElement).toBe(q(`[data-stop-row="${both.id}"]`));
  });
  it("focus on a stop's row rings its mark; leaving the strip lets the ring go", async () => {
    share({ line: "bart:yellow" });
    await show(live());
    const row = q<HTMLButtonElement>("[data-stop-row]")!;
    await act(() => row.focus());
    expect(useSharedNow().ringStop).toBe(row.getAttribute("data-stop-row"));
    await act(() => row.blur());
    expect(useSharedNow().ringStop).toBeNull();
  });
});

/** The store as it stands, read through a throwaway render. */
function useSharedNow() {
  let got: ReturnType<typeof useShared> | undefined;
  const probe = document.createElement("div");
  const r = createRoot(probe);
  act(() => r.render(createElement(() => ((got = useShared()), null))));
  act(() => r.unmount());
  return got!;
}

describe("folds", () => {
  const folding = model.lines.find((l) => l.stops.filter((s) => {
    const st = model.stations[s.station]!;
    return (st.system === "muni" || st.system === "vta") && st.rank === 2 && !st.change.length;
  }).length >= 5)!;
  it("three or more quiet street stops fold into a disclosure that opens to them", async () => {
    expect(folding).toBeTruthy();
    share({ line: folding.id });
    await show(live());
    const fold = q<HTMLButtonElement>("[data-fold]")!;
    expect(fold.getAttribute("aria-expanded")).toBe("false");
    expect(fold.textContent).toMatch(/^\d+ stops, .+ to .+$/);
    const before = host.querySelectorAll("[data-stop-row]").length;
    await act(() => fold.click());
    expect(q("[data-fold]")!.getAttribute("aria-expanded")).toBe("true");
    expect(host.querySelectorAll("[data-stop-row]").length).toBe(before + Number(fold.textContent!.match(/^\d+/)![0]));
    // Every stop is in the strip, folded or not.
    const rows = [...host.querySelectorAll("[data-stop-row]")].map((r) => r.getAttribute("data-stop-row"));
    for (const st of ids(folding.id)) {
      const open = host.querySelectorAll("[data-fold][aria-expanded=false]").length;
      if (!open) expect(rows).toContain(st.id);
    }
  });
});

describe("the trains", () => {
  const NOW = Date.parse("2026-11-24T17:57:00-08:00");
  const corridor = createCorridor(mapStations());
  const names = new Map(model.stations.map((s) => [s.id, s.name]));
  const words: LinesLive["words"] = {
    otherTrainParts, netMarkState, systemName: SYSTEM_NAME, stationName: (id) => names.get(id),
    lineOf: (id) => { const l = model.lines.find((x) => x.id === id); return l ? { name: lineLabel(l), color: l.color } : undefined; },
  };
  // BART's feed as its status row gives it: the strip says it as the island's card does.
  const status = [{ system: "bart", feed: "bart", positions: "estimated", asOf: new Date(NOW).toISOString(), stale: false, vehicles: 3 }] as unknown as LinesLive["status"];
  const green = ids("bart:green");
  const between: NetworkVehicle = {
    id: "bart:g1", system: "bart", line: "bart:green", alongM: 0, reverse: false, asOf: new Date(NOW - 20_000).toISOString(), source: "estimated",
    prev: { station: green[2]!.id, at: new Date(NOW - 60_000).toISOString() }, next: { station: green[3]!.id, at: new Date(NOW + 60_000).toISOString() },
    destination: green.at(-1)!.name, provenance: "live",
  } as NetworkVehicle;
  const standing: NetworkVehicle = { ...between, id: "bart:g2", source: "reported", standing: green[5]!.id, prev: undefined, next: undefined, destination: undefined } as NetworkVehicle;
  const elsewhere: NetworkVehicle = { ...between, id: "bart:r1", line: "bart:red" } as NetworkVehicle;
  const onBart = (over: Partial<LinesLive> = {}) => live({ words, status, now: NOW, vehicles: [between, standing, elsewhere], ...over });
  const rowIds = () => [...host.querySelectorAll("[data-stop-row], [data-train-row]")].map((r) => r.getAttribute("data-stop-row") ?? `train:${r.getAttribute("data-train-row")}`);

  it("sit between the two stops they are between, or after the one they stand at; no other line's", async () => {
    share({ line: "bart:green" });
    await show(onBart());
    const order = rowIds();
    expect(order.indexOf("train:bart:g1")).toBe(order.indexOf(green[2]!.id) + 1);
    expect(order.indexOf(green[3]!.id)).toBe(order.indexOf("train:bart:g1") + 1);
    expect(order.indexOf("train:bart:g2")).toBe(order.indexOf(green[5]!.id) + 1);
    expect(order).not.toContain("train:bart:r1");
    expect(q("h3")!.textContent).toBe("Green line, · 2 trains");
    // The board's "·" is drawn; a screen reader hears a comma.
    expect(q("h3 > span:last-child > [aria-hidden]")!.textContent).toBe("· ");
  });
  it("a row is a button said in full, with its kind's tile and the mark for how its place is known", async () => {
    share({ line: "bart:green" });
    await show(onBart());
    const row = q<HTMLButtonElement>('[data-train-row="bart:g1"]')!;
    expect(row.tagName).toBe("BUTTON");
    expect(row.getAttribute("aria-pressed")).toBe("false");
    expect(row.querySelector("[data-said]")!.textContent).toBe(`Green line to ${green.at(-1)!.name}, between ${green[2]!.name} and ${green[3]!.name}, estimated from BART’s stop times, 20 seconds ago`);
    expect(row.querySelector('[data-state="estimated"]')).not.toBeNull();
    // What the view doesn't give is left out: no destination, so no "to".
    const still = q('[data-train-row="bart:g2"] [data-said]')!.textContent!;
    expect(still).toMatch(new RegExp(`^Green line, at ${green[5]!.name}, reported`));
    expect(still).not.toContain(" to ");
  });
  it("choosing a row picks its train, and choosing it picked lets it go; focus rings its mark", async () => {
    share({ line: "bart:green" });
    const l = onBart();
    await show(l);
    const row = q<HTMLButtonElement>('[data-train-row="bart:g1"]')!;
    await act(() => row.focus());
    expect(useSharedNow().ring).toBe("bart:g1");
    await act(() => row.click());
    expect(l.onPick).toHaveBeenCalledWith("bart:g1");
    expect(useSharedNow().from).toBe(row);
    await show(onBart({ pick: "bart:g1", onPick: l.onPick }));
    expect(q('[data-train-row="bart:g1"]')!.getAttribute("aria-pressed")).toBe("true");
    await act(() => q<HTMLButtonElement>('[data-train-row="bart:g1"]')!.click());
    expect(l.onPick).toHaveBeenLastCalledWith(null);
    await act(() => q<HTMLButtonElement>('[data-train-row="bart:g1"]')!.blur());
    expect(useSharedNow().ring).toBeNull();
  });
  it("a standing train's row says on screen that it is standing at the stop above it (board 26)", async () => {
    share({ line: "bart:green" });
    await show(onBart());
    const seen = (id: string) => q(`[data-train-row="${id}"] > [aria-hidden]:last-child`)!.textContent!;
    expect(seen("bart:g2")).toContain(`Green line · ${STANDING_SAID}`);
    expect(seen("bart:g1")).toMatch(new RegExp(`^To ${green.at(-1)!.name}Estimated`));
    expect(seen("bart:g1")).not.toContain(STANDING_SAID);
  });
  it("a line the drawing doesn't show leaves the strip, with its trains, and comes back when it is drawn again", async () => {
    share({ line: "bart:green" });
    await show(onBart());
    expect(q("[data-strip]")!.getAttribute("data-strip")).toBe("bart:green");
    // BART switched off: Caltrain is shown, and no BART train is offered as a pick.
    await show(onBart(), { ...defaults(), bart: false });
    expect(q("[data-strip]")!.getAttribute("data-strip")).toBe("caltrain");
    expect(q<HTMLSelectElement>("select")!.value).toBe("caltrain");
    expect(host.querySelectorAll('[data-train-row^="bart:"]')).toHaveLength(0);
    // Green alone switched off (WP32): the same, and its option is disabled and says so.
    await show(onBart(), defaults(), new Set(["bart:green"]));
    expect(q("[data-strip]")!.getAttribute("data-strip")).toBe("caltrain");
    expect(host.querySelectorAll('[data-train-row^="bart:"]')).toHaveLength(0);
    const opt = q<HTMLOptionElement>('option[value="bart:green"]')!;
    expect(opt.disabled).toBe(true);
    expect(opt.textContent).toBe("BART Green line (switched off)");
    expect(q<HTMLOptionElement>('option[value="bart:red"]')!.disabled).toBe(false);
    // The choice is kept: drawn again, Green is back.
    await show(onBart());
    expect(q("[data-strip]")!.getAttribute("data-strip")).toBe("bart:green");
  });
  it("a stop's chips are only for lines the drawing shows", async () => {
    const both = ids("bart:yellow").find((s) => s.lines.includes("bart:red"))!;
    share({ line: "bart:yellow" });
    await show(onBart(), defaults(), new Set(["bart:red"]));
    const names = [...host.querySelectorAll(`li:has(> [data-stop-row="${both.id}"]) [role="group"] button`)].map((b) => b.getAttribute("aria-label"));
    expect(names).not.toContain("Show this stop on the Red line");
  });
  it("with Caltrain off, the first line drawn in the chooser's order; with every line off, no train at all", async () => {
    await show(onBart(), { ...defaults(), caltrain: false });
    const first = model.lines.find((l) => l.system === "bart")!;
    expect(q("[data-strip]")!.getAttribute("data-strip")).toBe(first.id);
    const t = { train: 427, lat: 0, lon: 0, between: ["san-mateo", "burlingame"], fraction: 0.2, asOf: new Date(NOW).toISOString(), provenance: "schedule", service: "limited", direction: "nb", boarding: false } as MapVehicle;
    const none = Object.fromEntries(Object.keys(defaults()).map((k) => [k, false])) as SystemsOn;
    await show(onBart({ caltrain: [t], corridor }), none);
    expect(q("[data-strip]")!.getAttribute("data-strip")).toBe("caltrain");
    expect(host.querySelectorAll("[data-train-row]")).toHaveLength(0);
    expect(q("[data-strip-empty]")!.textContent).toBe(OFF_SAID);
  });
  it("Caltrain's rows are the Bay pane's, each saying its direction, between their stops", async () => {
    const t = { train: 427, lat: 0, lon: 0, between: ["san-mateo", "burlingame"], fraction: 0.2, asOf: new Date(NOW - 40_000).toISOString(), provenance: "schedule", service: "limited", direction: "nb", boarding: false } as MapVehicle;
    await show(live({ words, now: NOW, corridor, caltrain: [t] }));
    const order = rowIds();
    const at = order.indexOf("train:427");
    expect(at).toBeGreaterThan(0);
    // The line runs north to south: a northbound train between San Mateo and Burlingame is after Burlingame.
    expect([order[at - 1], order[at + 1]].sort()).toEqual(["burlingame", "san-mateo"]);
    expect(q('[data-train-row="427"]')!.textContent).toContain("Northbound");
    expect(q("h3")!.textContent).toBe("Caltrain, · 1 train");
  });
  it("before the stream answers: no count and no none, the kit's Skeleton", async () => {
    share({ line: "bart:green" });
    await show(onBart({ heard: "waiting" }));
    expect(q("h3")!.textContent).toBe("Green line");
    expect(q('[aria-busy="true"]')).not.toBeNull();
    expect(host.querySelectorAll("[data-train-row]")).toHaveLength(0);
  });
  it("no trains on a line in a live view: says so, with no count", async () => {
    share({ line: "bart:green" });
    await show(onBart({ vehicles: [] }));
    expect(q("[data-strip-empty]")!.textContent).toBe("No trains on this line right now");
    expect(q("h3")!.textContent).toBe("Green line");
  });
  type Row = NonNullable<LinesLive["status"]>[number];
  it("a silent system: no count, no rows, the no-live-data sentence, its stops still there", async () => {
    const silent = { system: "bart", feed: "bart", positions: "none", asOf: null, stale: false, vehicles: 0 } as Row;
    share({ line: "bart:green" });
    // Even with a vehicle in hand, a silent row places none.
    await show(onBart({ status: [silent] }));
    expect(q("h3")!.textContent).toBe("Green line");
    expect(q("[data-strip-empty]")!.textContent).toBe("No live data from BART right now, so no trains are placed. Its stops are below.");
    expect(host.querySelectorAll("[data-train-row]")).toHaveLength(0);
    expect(host.querySelectorAll("[data-stop-row]").length).toBe(green.length);
  });
  it("a view set aside as too old: no count and no none, the card's words", async () => {
    share({ line: "bart:green" });
    await show(onBart({ heard: "old", status: undefined, vehicles: [] }));
    expect(q("h3")!.textContent).toBe("Green line");
    expect(q("[data-strip-empty]")!.textContent).toBe("Live data is more than 10 minutes old, so no trains are placed. Its stops are below.");
    expect(host.textContent).not.toContain("No trains on this line");
  });
  it("a stream that hasn't answered: no count and no none, the card's words", async () => {
    share({ line: "bart:green" });
    await show(onBart({ heard: "unheard", status: undefined, vehicles: null }));
    expect(q("h3")!.textContent).toBe("Green line");
    expect(q("[data-strip-empty]")!.textContent).toBe("Live data hasn’t reached the page yet, so no trains are placed. Its stops are below.");
  });
  it("a ferry's words, a Caltrain train standing", () => {
    expect(noTrains("ferry")).toBe("No boats on this route right now");
    expect(stripState("answered", "ferry", "Ferries")).toEqual({ kind: "none", said: "No live data from Ferries right now, so no boats are placed. Its stops are below." });
    expect(caltrainPlace({ train: 101, between: ["millbrae", "millbrae"], direction: "sb" })).toEqual({ id: "101", standing: "millbrae", reverse: false });
  });
  it("Caltrain counts from the timetable once the page isn't waiting, with or without a live service", () => {
    for (const h of ["none", "unheard", "answered", "stale", "old"] as const) expect(stripState(h, "caltrain", "Caltrain").kind, h).toBe("live");
    expect(stripState("waiting", "caltrain", "Caltrain").kind).toBe("wait");
  });
  it("says no live data exactly where the system's card does, and the card's words for a stream not heard or set aside", () => {
    expect(STRIP_UNHEARD).toBe(LIVE_UNHEARD);
    expect(STRIP_OLD).toBe(LIVE_OLD);
    const at = new Date(NOW).toISOString();
    const rows: Row[] = [
      { system: "bart", feed: "bart", positions: "estimated", asOf: at, stale: false, vehicles: 3 },
      { system: "bart", feed: "bart", positions: "estimated", asOf: at, stale: false, vehicles: 0 },
      { system: "bart", feed: "bart", positions: "estimated", asOf: at, stale: true, vehicles: 0 },
      { system: "bart", feed: "bart", positions: "estimated", asOf: at, stale: true, vehicles: 2 },
      { system: "muni", feed: "511", positions: "reported", asOf: null, stale: false, vehicles: 0 },
      { system: "ferry", feed: "511", positions: "none", asOf: at, stale: false, vehicles: 0 },
    ] as Row[];
    for (const s of rows) {
      const card = cardNote(s.system, { on: true, missing: false, status: s, heard: "answered" });
      expect(silentRow(s), JSON.stringify(s)).toBe(card === NO_LIVE_DATA);
      expect(stripState("answered", s.system, "X", s).kind, JSON.stringify(s)).toBe(card === NO_LIVE_DATA ? "none" : "live");
    }
    for (const heard of ["unheard", "old", "answered", "stale", "none"] as const) {
      const card = cardNote("bart", { on: true, missing: false, heard });
      const st = stripState(heard, "bart", "BART");
      expect(st.kind, heard).toBe("none");
      expect(st.kind === "none" && st.said.startsWith(card === NO_LIVE_DATA ? "No live data from BART right now, " : `${card}, `), heard).toBe(true);
    }
  });
});

describe("the line follows a pick", () => {
  it("a station on another line shows its line", async () => {
    const st = ids("bart:green").find((s) => !s.lines.includes("caltrain") && s.lines[0] === "bart:green")!;
    await show(live({ stop: st.id }));
    expect(q("[data-strip]")!.getAttribute("data-strip")).toBe("bart:green");
  });
  it("a train shows its own line", async () => {
    await show(live({ pick: "bart:1", vehicles: [{ id: "bart:1", line: "bart:red" } as NonNullable<LinesLive["vehicles"]>[number]] }));
    expect(q("[data-strip]")!.getAttribute("data-strip")).toBe("bart:red");
  });
  it("never a line the drawing doesn't show", async () => {
    await show(live({ pick: "bart:1", vehicles: [{ id: "bart:1", line: "bart:red" } as NonNullable<LinesLive["vehicles"]>[number]] }), { ...defaults(), bart: false });
    expect(q("[data-strip]")!.getAttribute("data-strip")).toBe("caltrain");
  });
});

describe("a joined station picked (one mark for Caltrain's and BART's Millbrae)", () => {
  const f = stationFacts(model, "millbrae")!;
  const bart = f.members.find((x) => x.system === "bart")!;
  it("is the picked row on another member's line, and its card's Red chip finds that row", async () => {
    expect(bart.lines).toContain("bart:red");
    host.id = "map-pane";
    share({ line: "bart:red" });
    await show(live({ stop: "millbrae" }));
    expect(q("[data-strip]")!.getAttribute("data-strip")).toBe("bart:red");
    const row = q(`[data-stop-row="${bart.id}"]`)!;
    expect(row.getAttribute("aria-pressed")).toBe("true");
    // What the card's "Show Millbrae on the BART Red line" brings into view: BART's row, not a Caltrain id it lacks.
    expect(rowOf(f.members, "millbrae", "bart:red")).toBe(row);
    expect(rowOf(f.members, "millbrae")).toBe(row);
  });
  it("its card disables the chip of a line the drawing doesn't show", () => {
    const card = new DOMParser().parseFromString(
      renderToString(createElement(StationCard, { model, live: live({ stop: "millbrae" }), kit: kitOf(bayModule), shared: useSharedNow(), systems: defaults(), off: new Set(["bart:red"]) })),
      "text/html",
    ).body;
    const red = [...card.querySelectorAll<HTMLButtonElement>('[role="group"] button')].find((b) => b.textContent === "Red")!;
    expect(red.disabled).toBe(true);
    expect(red.getAttribute("aria-label")).toBe("Show Millbrae on the BART Red line (switched off)");
    const yellow = [...card.querySelectorAll<HTMLButtonElement>('[role="group"] button')].find((b) => b.textContent === "Yellow")!;
    expect(yellow.disabled).toBe(false);
  });
});
