// @vitest-environment jsdom
// The strip's stops (WP31, item 3, board 26): the "Line" chooser grouped by system with a switched-off group disabled,
// Caltrain's stops the links to their Areas, another system's stops buttons that pick the station, its other lines as
// chips that show the same stop on that line with focus kept on it, quiet street stops folded, and the line following
// a pick. The rows' placing is ./strip.test.ts's.
import { SYSTEM_NAME } from "@caltrip/data/network";
import { act } from "preact/test-utils";
import { createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defaults, type SystemsOn } from "../systems";
import { linesKit } from "../bay";
import { share, useShared, type LinesLive } from "./lines";
import { Strip } from "./LineStrip";
import { diagramModel } from "./server";

const model = diagramModel();
const ids = (line: string) => model.lines.find((l) => l.id === line)!.stops.map((s) => model.stations[s.station]!);

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
const live = (over: Partial<LinesLive> = {}): LinesLive => ({
  pick: null, stop: null, onPick: vi.fn(), onStop: vi.fn(), onNames: vi.fn(), vehicles: [], caltrain: [], clock: () => 0, now: 0,
  heard: "answered", sheet: "half", onSheet: vi.fn(), wide: true, reduced: true, stations: [], interchanges: {},
  corridor: {} as LinesLive["corridor"], words: { systemName: SYSTEM_NAME } as LinesLive["words"], ...over,
});
function Host(p: { live: LinesLive; systems: SystemsOn }) {
  const s = useShared();
  return createElement(Strip, { model, live: p.live, kit: linesKit, shared: s, systems: p.systems });
}
const show = (l: LinesLive, systems: SystemsOn = defaults()) => act(() => root.render(createElement(Host, { live: l, systems })));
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
});
