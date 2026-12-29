// @vitest-environment jsdom
// Now from 960px: the board beside the hero follows the hero's trip and moment, over the real schedule files. Tuesday,
// December 29, 2026, 8:00 AM unless ?at says otherwise.
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { nextTrips, originFile, pairSource } from "@caltrip/data";
import { caltrainData } from "@caltrip/data/caltrain";
import { PICKER_STATIONS } from "../lib/schedule";

const NOW = "2026-12-29T08:00:00-08:00", EVENING = "2026-12-29T17:30:00-08:00";
const SFPA = { from: "san-francisco", to: "palo-alto" }, SJSF = { from: "san-jose-diridon", to: "san-francisco" };
const rides = caltrainData.trains.map((t) => t.number);
const next = (p: typeof SFPA, at: string, limit = 1) => nextTrips(pairSource(originFile(caltrainData, p.from)), p.from, p.to, new Date(at), { limit }).map((t) => t.train);
let host: HTMLElement;
let unmount = () => {};

beforeEach(() => {
  // The two islands share what was last saved on this page; each test is a page of its own.
  vi.resetModules();
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(NOW) });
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

/** Both islands on one page; `desk: false` is a window narrower than 960px, where the board isn't hydrated yet. */
async function open(path: string, desk = true) {
  history.replaceState(null, "", path);
  const { createRoot } = await import("react-dom/client");
  const { default: SavedTripIsland } = await import("./SavedTripIsland");
  const { default: NowDeskIsland } = await import("./NowDeskIsland");
  const root = createRoot(host);
  unmount = () => root.unmount();
  const page = (withDesk: boolean) => act(() => root.render(<>
    <div id="hero"><SavedTripIsland saved={SFPA} stations={PICKER_STATIONS} rides={rides} /></div>
    {withDesk ? <NowDeskIsland saved={SFPA} stations={PICKER_STATIONS} rides={rides} line={[]} timetableUrl="/map/timetable.json" /> : null}
  </>));
  page(desk);
  return { widen: () => page(true) };
}
const trainsIn = (sel: string) => [...host.querySelectorAll(`${sel} a[href^="/ride/"]`)].map((a) => Number(a.getAttribute("href")!.slice(6)));
const board = () => trainsIn('[aria-labelledby="desk-board"]');
const heading = () => host.querySelector("#desk-board")!.textContent;
const sub = () => host.querySelector("#desk-board + *")?.textContent;
const until = (f: () => void) => vi.waitFor(() => { act(() => {}); f(); }, { timeout: 4000 });
const save = async () => {
  await until(() => expect(host.querySelector("#hero form")).toBeTruthy());
  act(() => void host.querySelector("#hero form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
  await until(() => expect(trainsIn("#hero")[0]).toBe(next(SFPA, NOW)[0]));
};

describe("the desk board beside the hero", () => {
  it("with no saved trip it keeps every train; a trip saved there takes its train off the board", async () => {
    await open("/?trip=none");
    const hero = next(SFPA, NOW)[0];
    await until(() => expect(board()).toContain(hero));
    await save();
    await until(() => expect(board()).toHaveLength(4));
    expect(board()).not.toContain(hero);
  });
  it("a trip saved from another station moves the board to that station", async () => {
    await open("/?trip=none");
    await until(() => expect(board()).toHaveLength(4));
    const { saveTrip } = await import("../lib/saved-trip");
    act(() => saveTrip(SJSF));
    await until(() => expect(board()).toHaveLength(4));
    expect(heading()).toBe(`After the ${next(SJSF, NOW)[0]}`);
    expect(sub()).toBe("San Jose Diridon, northbound");
    expect(board()).not.toContain(next(SJSF, NOW)[0]);
    expect(fetch).toHaveBeenCalledWith("/schedule/san-jose-diridon.json");
  });
  it("a save after the timetable couldn't load says it is loading, not still offline", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("Failed to fetch"); }));
    await open("/?trip=none");
    const said = () => host.querySelector('[aria-labelledby="desk-board"]')!.textContent;
    await until(() => expect(said()).toContain("Can't load the timetable"));
    let arrive = () => {};
    vi.stubGlobal("fetch", vi.fn((url: string) => new Promise<Response>((done) => { arrive = () => done(new Response(JSON.stringify(originFile(caltrainData, /\/schedule\/(.+)\.json/.exec(String(url))![1]!)))); })));
    const { saveTrip } = await import("../lib/saved-trip");
    act(() => saveTrip(SJSF));
    await until(() => expect(said()).toContain("Loading the next trains"));
    expect(said()).not.toContain("Can't load the timetable");
    await until(() => expect(fetch).toHaveBeenCalled());
    arrive();
    await until(() => expect(board()).toHaveLength(4));
  });
  it("a board hydrated after the save (the window widened) knows of it", async () => {
    const { widen } = await open("/?trip=none", false);
    await save();
    widen();
    await until(() => expect(board()).toHaveLength(4));
    expect(board()).not.toContain(next(SFPA, NOW)[0]);
  });
  it("with ?at, lists the trains after that moment's hero", async () => {
    await open(`/?at=${encodeURIComponent(EVENING)}`);
    const hero = next(SFPA, EVENING)[0];
    await until(() => expect(trainsIn("#hero")[0]).toBe(hero));
    await until(() => expect(board()).toHaveLength(4));
    expect(board()).not.toContain(hero);
    // The trip's own trains among them come after the hero's, in the evening.
    expect(next(SFPA, EVENING, 8).slice(1)).toContain(board()[0]);
  });
  it("is headed by the hero's train, and by the origin when there is no hero", async () => {
    await open("/?trip=none");
    await until(() => expect(board()).toHaveLength(4));
    expect(heading()).toBe("Next trains · San Francisco southbound");
    await save();
    await until(() => expect(heading()).toBe(`After the ${next(SFPA, NOW)[0]}`));
    expect(sub()).toBe("San Francisco, southbound");
  });
  it("isn't headed 'After the N' while it lists a train that leaves before N and skips the rider's stop", async () => {
    const pair = { from: "millbrae", to: "tamien" }, at = "2026-12-29T06:00:00-08:00";
    localStorage.setItem("caltrip.savedTrip", JSON.stringify(pair));
    await open(`/?at=${encodeURIComponent(at)}`);
    await until(() => expect(board()).toHaveLength(4));
    expect(board()[0]).not.toBe(next(pair, at)[0]);
    expect(next(pair, at, 8)).not.toContain(board()[0]);
    expect(heading()).toBe("Next trains · Millbrae southbound");
    expect(sub()).toBeUndefined();
  });
  it("an empty board is headed by the hero only when the hero leaves inside the board's three hours", async () => {
    const said = () => host.querySelector('[aria-labelledby="desk-board"]')!.textContent;
    await open(`/?at=${encodeURIComponent("2026-12-29T02:09:00-08:00")}`); // the 102 leaves at 4:55
    await until(() => expect(said()).toContain("No more trains this way"));
    expect(heading()).toBe("After the 102");
  });
  it("an empty board whose three hours end before the hero leaves isn't headed by it", async () => {
    await open(`/?at=${encodeURIComponent("2026-12-29T01:44:00-08:00")}`);
    await until(() => expect(host.querySelector('[aria-labelledby="desk-board"]')!.textContent).toContain("No more trains this way"));
    expect(heading()).toBe("Next trains · San Francisco southbound");
  });
  it("with ?at, is headed by that moment's hero", async () => {
    await open(`/?at=${encodeURIComponent(EVENING)}`);
    await until(() => expect(heading()).toBe(`After the ${next(SFPA, EVENING)[0]}`));
    expect(trainsIn("#hero")[0]).toBe(next(SFPA, EVENING)[0]);
  });
  it("an ?at that is no date is the clock's now, as the hero has it", async () => {
    await open("/?at=soon");
    await until(() => expect(trainsIn("#hero")[0]).toBe(next(SFPA, NOW)[0]));
    await until(() => expect(board()).toHaveLength(4));
    expect(board()).not.toContain(next(SFPA, NOW)[0]);
  });
});
