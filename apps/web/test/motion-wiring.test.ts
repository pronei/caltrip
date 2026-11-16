// @vitest-environment jsdom
// WP7 Task 9: the islands' motion wiring. Rows carry under a stable key, and every island's minutes change together on
// the shared wall-clock minute (the rider's clock only: not a replay's offset, not the scenario's fixed moment).
import { createElement as h } from "react";
import { act } from "preact/test-utils";
import { createRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ scenario: false, unsubscribe: vi.fn(), onMinute: vi.fn() }));

vi.mock("@caltrip/ui", async (real) => ({ ...(await real<typeof import("@caltrip/ui")>()), onMinute: state.onMinute }));
vi.mock("../src/lib/mode", async (real) => {
  const mod = await real<typeof import("../src/lib/mode")>();
  return { ...mod, get SCENARIO() { return state.scenario; } };
});

const { Row } = await import("../src/islands/Row");
const { useNow } = await import("../src/lib/live");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("Row", () => {
  it("writes its carry key on the <li>", () => {
    const html = renderToString(h(Row, { carryKey: "row-nb-526-18:20" }, "526"));
    expect(html).toMatch(/^<li[^>]*data-carry="row-nb-526-18:20"/);
  });
});

describe("useNow and the shared minute", () => {
  beforeEach(() => {
    state.scenario = false;
    state.unsubscribe.mockReset();
    state.onMinute.mockReset().mockReturnValue(state.unsubscribe);
  });
  afterEach(() => {
    document.body.innerHTML = "";
  });

  const mount = (offsetMs?: number) => {
    function Clock() {
      useNow(offsetMs === undefined ? undefined : { offsetMs });
      return null;
    }
    const root = createRoot(document.body.appendChild(document.createElement("div")));
    act(() => root.render(h(Clock)));
    return root;
  };

  it("subscribes once on the rider's clock and unsubscribes on unmount", () => {
    const root = mount();
    expect(state.onMinute).toHaveBeenCalledTimes(1);
    expect(state.unsubscribe).not.toHaveBeenCalled();
    act(() => root.unmount());
    expect(state.unsubscribe).toHaveBeenCalledTimes(1);
  });

  it("does not subscribe with a replay's clock offset", () => {
    const root = mount(5000);
    expect(state.onMinute).not.toHaveBeenCalled();
    act(() => root.unmount());
  });

  it("does not subscribe in the scenario", () => {
    state.scenario = true;
    const root = mount();
    expect(state.onMinute).not.toHaveBeenCalled();
    act(() => root.unmount());
  });
});
