// @vitest-environment jsdom
import { act } from "preact/test-utils";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SystemId } from "@caltrip/data/network";
import { useLineCard, type LineCardApi } from "./useLineCard";

const MULTI: ReadonlySet<SystemId> = new Set(["bart", "muni"]);
let api: LineCardApi, root: Root, host: HTMLElement, hover = true;
function Host() {
  api = useLineCard(MULTI);
  return (
    <>
      <span data-chip="bart"><button type="button">BART</button></span>
      <span data-chip="muni"><button type="button">Muni Metro</button></span>
      <div data-line-card=""><button type="button" role="switch" aria-checked="true">Red</button></div>
    </>
  );
}
type Ev = { pointerType?: string; key?: string; relatedTarget?: EventTarget | null };
const ev = (x: Ev = {}) => ({ pointerType: "mouse", relatedTarget: null, preventDefault: vi.fn(), stopPropagation: vi.fn(), ...x }) as never;
const on = (fn: () => void) => act(() => void fn());
const wait = (ms: number) => act(() => void vi.advanceTimersByTime(ms));
const enter = (s: SystemId, pointerType = "mouse") => on(() => api.chip(s).onPointerEnter(ev({ pointerType })));
const leave = (s: SystemId) => on(() => api.chip(s).onPointerLeave(ev()));

beforeEach(() => {
  vi.useFakeTimers();
  hover = true;
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("hover: hover") ? hover : false }));
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => root.render(<Host />));
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("useLineCard, with a mouse", () => {
  it("opens after 150 ms of rest on a chip with several lines, and not on one without", () => {
    enter("bart");
    wait(149);
    expect(api.open).toBeNull();
    wait(1);
    expect(api.open).toBe("bart");
    on(() => api.close());
    enter("caltrain");
    wait(500);
    expect(api.open).toBeNull();
  });
  it("a sweep past a chip opens nothing", () => {
    enter("bart");
    wait(100);
    leave("bart");
    wait(500);
    expect(api.open).toBeNull();
  });
  it("moving to another such chip swaps at once", () => {
    enter("bart");
    wait(150);
    leave("bart");
    enter("muni");
    expect(api.open).toBe("muni");
    wait(500);
    expect(api.open).toBe("muni");
  });
  it("moving to another chip takes focus along from a switch that goes away, and otherwise leaves it", () => {
    enter("bart");
    wait(150);
    enter("muni");
    expect(document.activeElement).toBe(document.body);
    on(() => host.querySelector<HTMLElement>("[role=switch]")!.focus());
    enter("bart");
    expect(document.activeElement).toBe(host.querySelector("[data-chip=bart] button"));
    expect(api).toMatchObject({ open: "bart", leaving: false });
  });
  it("leaving the chip closes after 80 ms unless the card is entered; leaving the card closes at once", () => {
    enter("bart");
    wait(150);
    leave("bart");
    wait(79);
    expect(api.leaving).toBe(false);
    on(() => api.card.onPointerEnter());
    wait(500);
    expect(api.open).toBe("bart");
    on(() => api.card.onPointerLeave(ev()));
    expect(api.leaving).toBe(true);
    enter("bart");
    wait(150);
    leave("bart");
    wait(80);
    expect(api.leaving).toBe(true);
  });
  it("from the card back onto its own chip, it stays", () => {
    enter("bart");
    wait(150);
    on(() => api.card.onPointerEnter());
    on(() => api.card.onPointerLeave(ev({ relatedTarget: host.querySelector("[data-chip=bart] button") })));
    enter("bart");
    wait(500);
    expect(api).toMatchObject({ open: "bart", leaving: false });
  });
  it("the card is gone 120 ms after it starts to leave", () => {
    enter("bart");
    wait(150);
    on(() => api.close());
    expect(api).toMatchObject({ open: "bart", leaving: true });
    wait(120);
    expect(api).toMatchObject({ open: null, leaving: false });
  });
  it("where nothing can hover, resting opens nothing", () => {
    hover = false;
    enter("bart");
    wait(500);
    expect(api.open).toBeNull();
  });
  it("a press on a system without lines closes another's card", () => {
    on(() => api.pressed("bart", "mouse"));
    on(() => api.pressed("all", "mouse"));
    expect(api.leaving).toBe(true);
  });
});

describe("useLineCard, by touch and by keyboard", () => {
  it("a touch pointer never opens it by entering", () => {
    enter("bart", "touch");
    wait(500);
    expect(api.open).toBeNull();
  });
  it("a press opens at once; by touch a second press on the open chip closes it, by mouse it stays", () => {
    on(() => api.pressed("bart", "touch"));
    expect(api.open).toBe("bart");
    on(() => api.pressed("bart", "touch"));
    expect(api.leaving).toBe(true);
    wait(120);
    on(() => api.pressed("bart", "mouse"));
    on(() => api.pressed("bart", "mouse"));
    expect(api).toMatchObject({ open: "bart", leaving: false });
  });
  it("says whether a finger opened it", () => {
    on(() => api.pressed("bart", "touch"));
    expect(api.touch).toBe(true);
    on(() => api.pressed("muni", "mouse"));
    expect(api.touch).toBe(false);
  });
  it("a scroll of more than 12px closes it, but not one that follows quiet()", () => {
    on(() => api.scrolled(100));
    on(() => api.pressed("bart", "touch"));
    on(() => api.scrolled(112));
    expect(api.leaving).toBe(false);
    on(() => api.quiet());
    on(() => api.scrolled(400));
    expect(api.leaving).toBe(false);
    wait(1000);
    on(() => api.scrolled(413));
    expect(api.leaving).toBe(true);
  });
  it("Escape closes and gives focus back to the chip; ArrowDown on the chip goes into the card", () => {
    const chip = host.querySelector<HTMLElement>("[data-chip=bart] button")!, first = host.querySelector<HTMLElement>("[data-line-card] button")!;
    chip.focus();
    on(() => api.pressed("bart", ""));
    on(() => api.chip("bart").onKeyDown(ev({ key: "ArrowDown" })));
    expect(document.activeElement).toBe(first);
    on(() => api.card.onKeyDown(ev({ key: "Escape" })));
    expect(document.activeElement).toBe(chip);
    expect(api.leaving).toBe(true);
  });
  it("ArrowDown with no card open opens it and goes in", () => {
    on(() => api.chip("bart").onKeyDown(ev({ key: "ArrowDown" })));
    expect(api.open).toBe("bart");
    wait(20);
    expect((document.activeElement as HTMLElement).textContent).toBe("Red");
  });
  it("Down while the card is leaving goes in, and leaves nothing behind for the next card", () => {
    on(() => api.chip("bart").onKeyDown(ev({ key: "ArrowDown" })));
    on(() => api.close(true));
    on(() => api.chip("bart").onKeyDown(ev({ key: "ArrowDown" })));
    expect(document.activeElement?.getAttribute("role")).toBe("switch");
    on(() => api.close(true));
    wait(500);
    enter("bart");
    wait(150);
    expect(api.open).toBe("bart");
    expect(document.activeElement?.getAttribute("role")).not.toBe("switch");
  });
  it("the scroll that brings a focused switch into view doesn't close it; a later one does", () => {
    on(() => api.pressed("bart", ""));
    on(() => host.querySelector<HTMLElement>("[role=switch]")!.focus());
    on(() => api.scrolled(60));
    expect(api.leaving).toBe(false);
    wait(800);
    on(() => api.scrolled(120));
    expect(api.leaving).toBe(true);
  });
});
