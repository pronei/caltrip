// @vitest-environment jsdom
// A station chosen in the pane's list (one system on) while the map is still on its way, and after it couldn't start.
// MapLibre doesn't run here: the controller is a stand-in that is ready, or fails, when the test says.
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { emptySystems, interchanges, pageNetwork, ringExtents, systemLines, systemOperators } from "../baymap/server";
import { STORAGE_KEY } from "../baymap/systems";
import { firstPaint, HOME_STATION, mapStations } from "../map/server";
import BayMapBay from "./BayMapBay";

const made = vi.hoisted(() => ({ ready: (_: unknown) => {}, fail: (_: Error) => {}, calls: 0 }));
vi.mock("../baymap/controller", () => ({
  createBayMap: () => new Promise((ok, no) => { made.calls++; made.ready = ok; made.fail = no; }),
}));

const N = pageNetwork();
const BART = { caltrain: false, bart: true, vta: false, muni: false, ferry: false, rail: false };
let host: HTMLElement;
let unmount = () => {};

beforeEach(async () => {
  made.calls = 0;
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    if (String(url) !== "/map/network.json") throw new TypeError("Failed to fetch");
    return new Response(JSON.stringify(N));
  }));
  vi.spyOn(console, "warn").mockImplementation(() => {});
  localStorage.clear();
  localStorage.setItem(STORAGE_KEY, JSON.stringify(BART));
  history.replaceState(null, "", "/map/");
  host = document.createElement("div");
  document.body.append(host);
  const { createRoot } = await import("react-dom/client");
  const root = createRoot(host);
  unmount = () => root.unmount();
  act(() => root.render(<BayMapBay shortcut="bay" tiles="/map/dev.pmtiles" tilesWhole stations={mapStations()} interchanges={interchanges()} operators={systemOperators()}
    preview={[]} extents={ringExtents()} empty={emptySystems()} systemLines={systemLines()} first={firstPaint()} notices={{}} connections={{}} home={HOME_STATION}
    timetableUrl="/map/timetable.json" networkUrl="/map/network.json" diagramUrl="/map/diagram.json" />));
  await until(() => { expect(list()).toBeTruthy(); expect(made.calls).toBe(1); });
});
afterEach(() => {
  act(() => unmount());
  host.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  history.replaceState(null, "", "/");
});

const until = (f: () => void) => vi.waitFor(() => { act(() => {}); f(); }, { timeout: 4000 });
const list = () => host.querySelector('[data-system-stations="bart"]');
/** A controller that answers every call and keeps the camera's. */
function stand() {
  const moves: unknown[][] = [];
  const c = new Proxy({}, { get: (_, k) => (k === "then" ? undefined : (...a: unknown[]) => { if (k === "showPlace" || k === "go" || k === "showStation") moves.push([k, ...a]); return true; }) });
  return { c, moves };
}
const at = (name: string) => N.stations.find((x) => x.system === "bart" && x.name === name)!.at;

describe("a station chosen in the pane's list", () => {
  it("before the map is ready: the last one is where the map goes when it is", async () => {
    const buttons = [...list()!.querySelectorAll<HTMLElement>("li button")];
    const last = buttons[1].querySelectorAll(":scope > span")[1].firstElementChild!.textContent!;
    act(() => { buttons[0].click(); buttons[1].click(); });
    const { c, moves } = stand();
    made.ready(c);
    await until(() => expect(moves).toEqual([["showPlace", at(last), 14]]));
  });
  it("a shortcut pressed after it wins", async () => {
    act(() => list()!.querySelector<HTMLElement>("li button")!.click());
    act(() => host.querySelector<HTMLElement>('a[href="/map/"], a[href="/map"]')!.click());
    const { c, moves } = stand();
    made.ready(c);
    await until(() => expect(moves.map((m) => m[0])).toEqual(["go"]));
  });
  it("after the map failed: the names stay, without buttons that would do nothing", async () => {
    const names = [...list()!.querySelectorAll("li")].map((x) => x.textContent);
    made.fail(new Error("no WebGL"));
    await until(() => expect(host.textContent).toContain("The map couldn't load here."));
    expect(list()!.querySelectorAll("li button")).toHaveLength(0);
    expect([...list()!.querySelectorAll("li")].map((x) => x.textContent)).toEqual(names);
  });
});
