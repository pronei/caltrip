// @vitest-environment jsdom
// What the timetable screens say when a service day matters: Saturday, Dec 26, 2026, 8:23 PM (weekend service), a
// weekday beside it, and pairs that never have a direct train. The islands run whole, over the real schedule files.
import { act } from "preact/test-utils";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { originFile, tripsOn } from "@caltrip/data";
import { caltrainData } from "@caltrip/data/caltrain";
import { PICKER_STATIONS, pairDay } from "../lib/schedule";
import PlanIsland from "./PlanIsland";
import SavedTripIsland from "./SavedTripIsland";
import StationBoardIsland from "./StationBoardIsland";
import TimetableIsland from "./TimetableIsland";

const SATURDAY = "2026-12-26T20:23:00-08:00", SUNDAY = "2026-12-27T09:00:00-08:00", TUESDAY = "2026-12-29T08:00:00-08:00";
const TZ = "America/Los_Angeles";
const SFPA = { from: "san-francisco", to: "palo-alto" };
const names = Object.fromEntries(PICKER_STATIONS.map((x) => [x.id, x.name]));
let host: HTMLElement;
let unmount = () => {};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    const id = /\/schedule\/(.+)\.json/.exec(String(url))?.[1];
    if (!id) throw new TypeError("Failed to fetch");
    return new Response(JSON.stringify(originFile(caltrainData, id)));
  }));
  localStorage.clear();
  host = document.createElement("div");
  document.body.append(host);
});
afterEach(() => {
  act(() => unmount());
  host.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  history.replaceState(null, "", "/");
});

async function show(node: ReactNode, at: string, path = "/") {
  vi.setSystemTime(new Date(at));
  history.replaceState(null, "", path);
  const { createRoot } = await import("react-dom/client");
  const root = createRoot(host);
  unmount = () => root.unmount();
  act(() => root.render(node));
}
const text = () => host.textContent!.replace(/\s+/g, " ");
const says = (what: string | RegExp) => vi.waitFor(() => expect(text()).toMatch(what), { timeout: 4000 });
const links = () => [...host.querySelectorAll("a")].map((a) => a.getAttribute("href"));
const click = (el: Element | undefined | null) => act(() => (el as HTMLElement).click());

const plan = (from: string, to: string, at: string) =>
  show(<PlanIsland options={[]} cadence={[]} fixture={SFPA} stations={PICKER_STATIONS} timeZone={TZ} fare="$8.50" rides={[]} />, at, `/plan?from=${from}&to=${to}`);
const rows = (date: string) => pairDay(SFPA.from, SFPA.to, date).map((d) => ({ train: d.train, service: "local" as const, departs: d.departs, arrives: d.arrives! }));
const timetable = (from: string, to: string, at: string) =>
  show(<TimetableIsland rows={rows("2026-12-30")} weekend={rows("2027-01-02")} weekendLabel="Saturdays, Sundays and holidays" weekendDate="2027-01-02" rides={[]} pair={SFPA} stations={PICKER_STATIONS} timeZone={TZ} />, at, `/timetable?from=${from}&to=${to}`);
const tab = (label: string) => [...host.querySelectorAll('[role="tab"]')].find((t) => t.textContent!.startsWith(label));
const panel = () => host.querySelector('[role="tabpanel"]:not([hidden])')!;
const trains = () => [...panel().querySelectorAll("tr[data-service] th")].map((x) => Number(/\d+/.exec(x.textContent!)![0]));
const board = (id: string, at: string) => {
  const p = (d: "nb" | "sb", label: string) => ({ id: d, label, rows: [], empty: { title: `No ${label.toLowerCase()} trains in the next 90 minutes`, body: "From the published timetable." } });
  return show(<StationBoardIsland stationId={id} initial="nb" names={names} panels={[p("nb", "Northbound"), p("sb", "Southbound")]} />, at);
};

describe("Plan on a day its trains don't run", () => {
  it("Gilroy to San Jose Diridon on a Saturday: no trains on weekends, and Monday's first", async () => {
    await plan("gilroy", "san-jose-diridon", SATURDAY);
    await says("No trains from Gilroy to San Jose Diridon today");
    expect(text()).toContain("No trains on weekends. Next: Monday 5:52 AM.");
    expect(text()).not.toMatch(/No direct train|connect with the rest/);
    // Nothing is listed, so nothing speaks for a list.
    expect(text()).not.toContain("Live delays and alerts");
    expect(text()).not.toContain("Later trains in the timetable");
  });
  it("on the Sunday, when Monday's trains are the next five, it says which day they are", async () => {
    await plan("gilroy", "san-jose-diridon", SUNDAY);
    await says("Trains to San Jose Diridon");
    await says(/No trains on weekends\. Next: Monday 5:52 AM\./);
  });
  it("after the day's last train on a Friday, says no more today", async () => {
    await plan("gilroy", "san-jose-diridon", "2026-12-18T21:00:00-08:00");
    await says("No more trains from Gilroy to San Jose Diridon today");
    expect(text()).toContain("Next: Monday 5:52 AM.");
    expect(text()).not.toContain("on weekends");
  });
});

describe("Plan for a pair with a change", () => {
  it("on a day the first leg runs: names the change and links each leg as a plan", async () => {
    await plan("gilroy", "palo-alto", "2026-12-29T05:00:00-08:00");
    await says("No direct train from Gilroy to Palo Alto");
    expect(text()).toContain("Change at San Jose Diridon.");
    expect(links()).toEqual(expect.arrayContaining(["/plan?from=gilroy&to=san-jose-diridon", "/plan?from=san-jose-diridon&to=palo-alto"]));
    expect(text()).not.toMatch(/Live delays|Later trains/);
  });
  it("on a Saturday: says when the first leg next runs, and links the legs' timetables instead", async () => {
    await plan("gilroy", "palo-alto", SATURDAY);
    await says("No direct train from Gilroy to Palo Alto");
    expect(text()).toContain("Change at San Jose Diridon. Gilroy to San Jose Diridon: no trains on weekends. Next: Monday 5:52 AM.");
    expect(links().filter((h) => h?.startsWith("/plan?"))).toEqual([]);
    expect(links()).toContain("/timetable?from=gilroy&to=san-jose-diridon");
  });
  it("a station no train calls at", async () => {
    await plan("palo-alto", "stanford", TUESDAY);
    await says("No trains from Palo Alto to Stanford");
    expect(text()).toContain("Stanford has no trains in the published timetable.");
    expect(text()).not.toMatch(/Change at|direct/);
  });
});

describe("Plan's list", () => {
  it("the way to later trains carries the pair", async () => {
    await plan("mountain-view", "san-francisco", SATURDAY);
    await says("Trains to San Francisco");
    expect([...host.querySelectorAll("a")].find((a) => /Later trains/.test(a.textContent!))?.getAttribute("href")).toBe("/timetable?from=mountain-view&to=san-francisco");
  });
  it("Fastest only on a weekend: the control is off and says why, and the list stays", async () => {
    await plan("san-francisco", "palo-alto", SATURDAY);
    await says("Weekend trains are all Local.");
    expect(host.querySelector<HTMLInputElement>('input[name="fastest"]')!.disabled).toBe(true);
    expect(host.querySelectorAll("li[data-row]").length).toBeGreaterThan(0);
  });
  it("Fastest only when none of the listed trains is one: says so and offers the way back", async () => {
    await plan("san-francisco", "palo-alto", "2026-12-29T21:00:00-08:00");
    await vi.waitFor(() => expect(host.querySelectorAll("li[data-row]")).toHaveLength(5));
    click(host.querySelector('input[name="fastest"]'));
    await says("None of these trains is an Express or a Limited.");
    click([...host.querySelectorAll("button")].find((b) => b.textContent === "Show all trains"));
    await vi.waitFor(() => expect(text()).not.toContain("None of these trains"));
    expect(host.querySelector<HTMLInputElement>('input[name="fastest"]')!.checked).toBe(false);
  });
});

describe("Timetable", () => {
  it("on a Saturday: Today is named and first, and Weekdays and Weekends are both there", async () => {
    await timetable("san-francisco", "palo-alto", SATURDAY);
    await says("Today · Sat");
    expect([...host.querySelectorAll('[role="tab"]')].map((t) => t.textContent)).toEqual(["Today · Sat", "Weekdays", "Weekends"]);
    expect(tab("Today")!.getAttribute("aria-selected")).toBe("true");
    // The rest of the service day: the 11:25 PM and the 12:05 AM are there.
    const day = tripsOn(caltrainData, SFPA.from, SFPA.to, "2026-12-26");
    expect(trains()).toEqual(day.filter((d) => d.departsAt >= Date.parse(SATURDAY) - 40 * 60_000).map((d) => d.train));
    expect(day.at(-1)!.departs).toBe("24:05");
    expect(panel().textContent).toMatch(/11:25.*12:05/);
    click(tab("Weekdays"));
    expect(trains()).toEqual(tripsOn(caltrainData, SFPA.from, SFPA.to, "2026-12-28").map((d) => d.train));
    expect(panel().textContent).toContain("Monday, Dec 28");
    click(tab("Weekends"));
    expect(trains()).toEqual(day.map((d) => d.train));
  });
  it("just after midnight: last night's 12:05 AM is next, then the day's own trains", async () => {
    await timetable("san-francisco", "palo-alto", "2026-12-27T00:02:00-08:00");
    await says("Today · Sun");
    const sunday = tripsOn(caltrainData, SFPA.from, SFPA.to, "2026-12-27");
    expect(trains()).toEqual([tripsOn(caltrainData, SFPA.from, SFPA.to, "2026-12-26").at(-1)!.train, ...sunday.map((d) => d.train)]);
    expect(panel().querySelector("tbody tr[data-service]")!.textContent).toContain("next train");
  });
  it("Fastest only leaves an all-Local day alone and says why", async () => {
    await timetable("san-francisco", "palo-alto", SATURDAY);
    await says("Today · Sat");
    expect(panel().textContent).toContain("Weekend trains are all Local.");
    const box = host.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
    expect(box.disabled).toBe(true);
    click(tab("Weekdays"));
    expect(box.disabled).toBe(false);
  });
  it("Gilroy to San Jose Diridon on a Saturday: the reason, and the weekday trains a tab away", async () => {
    await timetable("gilroy", "san-jose-diridon", SATURDAY);
    await says("No trains on weekends. Next: Monday 5:52 AM.");
    expect(text()).not.toMatch(/No direct train|connect with the rest/);
    click(tab("Weekdays"));
    expect(trains()).toHaveLength(4);
    expect(trains()).toContain(805);
  });
});

describe("a station's board on a day without trains", () => {
  it("Gilroy northbound on a Saturday: weekends have none, Monday's first, and its train", async () => {
    await board("gilroy", SATURDAY);
    await says("No northbound trains on weekends");
    expect(text()).toContain("Next: Monday 5:52 AM, to San Jose Diridon.");
    expect(links()).toContain("/ride/805");
    expect(host.querySelector("#board-nb")!.textContent).not.toContain("90 minutes");
    expect(text()).not.toContain("No live data for these trains");
  });
  it("College Park on a Saturday, both ways", async () => {
    await board("college-park", SATURDAY);
    await says("No northbound trains on weekends");
    expect(text()).toContain("No southbound trains on weekends");
  });
  it("a gap within the day keeps its 90 minutes and gives the next train", async () => {
    await board("gilroy", "2026-12-29T03:00:00-08:00");
    await says("No northbound trains in the next 90 minutes");
    expect(text()).toContain("Next: today 5:52 AM");
  });
});

describe("Now's saved trip on a day without trains", () => {
  it("says which days, never that there is no direct train", async () => {
    localStorage.setItem("caltrip.savedTrip", JSON.stringify({ from: "gilroy", to: "san-jose-diridon" }));
    await show(<SavedTripIsland saved={SFPA} stations={PICKER_STATIONS} rides={[]} />, SATURDAY);
    await says("No trains from Gilroy to San Jose Diridon today");
    expect(text()).toContain("No trains on weekends. Next: Monday 5:52 AM.");
    expect(text()).not.toMatch(/No direct train|connect with the rest/);
  });
});
