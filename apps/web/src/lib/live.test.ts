// @vitest-environment jsdom
import { createElement } from "react";
import { act } from "preact/test-utils";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { heardFrom, nowOffsetMs, tooOld, useNow, type Live } from "./live";

/** The service's real time in the test: a weekday evening. */
const SERVICE = Date.parse("2026-12-01T17:51:50-08:00");
const FIVE_MIN = 5 * 60_000;
type L = Pick<Live, "offsetMs" | "clockOffsetMs">;

describe("nowOffsetMs: the service's clock, as an offset to add to the device's", () => {
  it("with 511, the heartbeat's measure, to the second", () => {
    expect(nowOffsetMs({ offsetMs: 0, clockOffsetMs: -300_400 })).toBe(-300_000);
    expect(nowOffsetMs({ offsetMs: 0, clockOffsetMs: 1_600 })).toBe(2_000);
  });
  it("a replay's virtual clock; the device's before a heartbeat, with no service, or from a device's old copy", () => {
    expect(nowOffsetMs({ offsetMs: -86_400_000, clockOffsetMs: -86_400_000 })).toBe(-86_400_000);
    expect(nowOffsetMs({ offsetMs: -86_400_000, clockOffsetMs: null })).toBe(-86_400_000);
    expect(nowOffsetMs({ offsetMs: 0, clockOffsetMs: null })).toBe(0);
    expect(nowOffsetMs(null)).toBe(0);
    expect(nowOffsetMs(undefined)).toBe(0);
    expect(Object.is(nowOffsetMs({ offsetMs: 0, clockOffsetMs: -200 }), 0)).toBe(true);
  });
});

// #240: what the page has heard decides what a sentence may say about 511.
describe("heardFrom: what the page has heard on a stream", () => {
  const view = { source: "511", stale: false, asOf: "2026-12-01T17:51:00-08:00" } as unknown as Live["view"];
  const at = (o: Partial<Live>): Live => ({ view: null, stale: true, asOf: null, source: null, status: "connecting", offsetMs: 0, clockOffsetMs: null, cached: false, ...o });
  it("before hydration and while connecting, waiting", () => {
    expect(heardFrom(null, { service: true })).toBe("waiting");
    expect(heardFrom(at({}), { service: true })).toBe("waiting");
  });
  it("a stream that hasn't answered (3 s gone, or failed once before its first view) is unheard, not answered", () => {
    expect(heardFrom(at({ status: "fallback" }), { service: true })).toBe("unheard");
    // This device's own copy, shown while the service can't be reached, is not the service answering.
    expect(heardFrom(at({ status: "fallback", view, cached: true }), { service: true })).toBe("unheard");
  });
  it("a view of the service's own: answered, or stale when it isn't current", () => {
    expect(heardFrom(at({ status: "live", view, stale: false }), { service: true })).toBe("answered");
    expect(heardFrom(at({ status: "reconnecting", view, stale: true }), { service: true })).toBe("stale");
  });
  // #234: a view far behind the page's clock is set aside, and said to be.
  it("a view more than 10 minutes behind the page's clock is old; one that doesn't say when it was published never is", () => {
    const asOf = Date.parse("2026-12-01T17:40:00-08:00");
    const v = at({ status: "live", view, stale: false, asOf });
    expect(heardFrom(v, { service: true, now: asOf + 10 * 60_000 })).toBe("answered");
    expect(heardFrom(v, { service: true, now: asOf + 10 * 60_000 + 1 })).toBe("old");
    expect(heardFrom({ ...v, stale: true }, { service: true, now: asOf + 7 * 86_400_000 })).toBe("old");
    // Without the page's clock (a caller that doesn't set views aside), never old.
    expect(heardFrom(v, { service: true })).toBe("answered");
    expect(heardFrom({ ...v, asOf: null }, { service: true, now: asOf + 86_400_000 })).toBe("answered");
    expect(tooOld(v, asOf + 11 * 60_000)).toBe(true);
    expect(tooOld(v, null)).toBe(false);
  });
  it("no such topic, or no live service on the page: none", () => {
    expect(heardFrom(at({ status: "not-found" }), { service: true })).toBe("none");
    expect(heardFrom(at({ status: "live", view }), { service: false })).toBe("none");
    expect(heardFrom(null, { service: false })).toBe("none");
  });
});

describe("useNow", () => {
  let seen: (Date | null)[];
  let host: HTMLElement;
  let root: ReturnType<typeof createRoot>;
  function Probe({ live }: { live: L | null }) {
    seen.push(useNow(live));
    return null;
  }
  const show = (live: L | null) => act(() => root.render(createElement(Probe, { live })));
  const last = () => seen.at(-1)!;

  beforeEach(() => {
    vi.useFakeTimers();
    seen = [];
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    vi.useRealTimers();
  });

  it("a phone five minutes fast counts from the service's clock, not its own (#196)", () => {
    vi.setSystemTime(SERVICE + FIVE_MIN);
    show({ offsetMs: 0, clockOffsetMs: -FIVE_MIN - 120 });
    expect(last().getTime()).toBe(SERVICE);
  });

  it("before the first heartbeat, the device's clock; then the service's once it is measured", () => {
    vi.setSystemTime(SERVICE + FIVE_MIN);
    show({ offsetMs: 0, clockOffsetMs: null });
    expect(last().getTime()).toBe(SERVICE + FIVE_MIN);
    show({ offsetMs: 0, clockOffsetMs: -FIVE_MIN });
    expect(last().getTime()).toBe(SERVICE);
  });

  it("ticks on the service's minute, not the device's, so 'Leaves in' changes when the service's minute does", () => {
    vi.setSystemTime(SERVICE + FIVE_MIN);
    show({ offsetMs: 0, clockOffsetMs: -FIVE_MIN });
    // 17:51:50 on the service's clock: its next minute is 10 s away, before the 15 s tick.
    act(() => void vi.advanceTimersByTime(10_000));
    expect(last().getTime()).toBe(Date.parse("2026-12-01T17:52:00-08:00"));
    // And every service minute after.
    act(() => void vi.advanceTimersByTime(60_000));
    expect(seen.some((d) => d?.getTime() === Date.parse("2026-12-01T17:53:00-08:00"))).toBe(true);
  });

  it("a heartbeat's jitter under half a second doesn't move the clock", () => {
    vi.setSystemTime(SERVICE + FIVE_MIN);
    show({ offsetMs: 0, clockOffsetMs: -FIVE_MIN + 300 });
    const before = last().getTime();
    show({ offsetMs: 0, clockOffsetMs: -FIVE_MIN - 300 });
    expect(last().getTime()).toBe(before);
  });
});
