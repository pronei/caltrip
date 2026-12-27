// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { listenForEscape } from "./escape";

let shell: HTMLElement, off: () => void, picked: boolean, wide: boolean;
const calls: string[] = [];
const $ = (s: string) => shell.querySelector<HTMLElement>(s)!;
const esc = () => { const e = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }); (document.activeElement ?? document.body).dispatchEvent(e); return e; };

beforeEach(() => {
  calls.length = 0;
  picked = wide = false;
  vi.stubGlobal("matchMedia", () => ({ matches: wide }));
  vi.stubGlobal("requestAnimationFrame", (f: () => void) => { queueMicrotask(f); return 0; });
  document.body.innerHTML = `<div id="shell" data-sheet="peek" data-shortcut="bay"><button data-systems-button></button><div data-train-card></div>
    <button data-floating-glance aria-controls="map-pane"></button><button id="pane-button" aria-controls="map-pane"></button>
    <section><button data-sheet-handle></button><h3 tabindex="-1"></h3></section></div><button id="elsewhere"></button>`;
  shell = document.getElementById("shell")!;
  off = listenForEscape(shell, {
    picked: () => picked,
    hideCard: () => { calls.push("card"); $("[data-train-card]").removeAttribute("data-open"); },
    lower: () => { calls.push("sheet"); queueMicrotask(() => (shell.dataset.sheet = "peek")); },
    letGo: () => { calls.push("pick"); picked = false; },
  });
});
afterEach(() => { off(); vi.unstubAllGlobals(); document.body.innerHTML = ""; });
const settle = () => new Promise((r) => setTimeout(r, 5));

describe("Escape on the map", () => {
  it("closes one thing a press: the card, a phone's risen sheet, the picked train, then nothing", async () => {
    picked = true;
    $("[data-train-card]").dataset.open = "";
    shell.dataset.sheet = "half";
    expect(esc().defaultPrevented).toBe(true);
    expect(calls).toEqual(["card"]);
    esc(); await settle();
    expect(calls).toEqual(["card", "sheet"]);
    esc();
    expect(calls).toEqual(["card", "sheet", "pick"]);
    expect(esc().defaultPrevented).toBe(false);
    expect(calls).toHaveLength(3);
  });
  it("gives focus back to the Systems button that raised the sheet, or else to the sheet's handle", async () => {
    $("[data-systems-button]").click();
    shell.dataset.sheet = "half";
    $("h3").focus();
    esc(); await settle();
    expect(document.activeElement).toBe($("[data-systems-button]"));
    shell.dataset.sheet = "full";
    $("h3").focus();
    esc(); await settle();
    expect(document.activeElement).toBe($("[data-sheet-handle]"));
  });
  it("leaves focus alone when it isn't in the sheet", async () => {
    shell.dataset.sheet = "half";
    const other = document.getElementById("elsewhere")!;
    other.focus();
    esc(); await settle();
    expect(calls).toEqual(["sheet"]);
    expect(document.activeElement).toBe(other);
  });
  it("beside the map the sheet is a pane: only the pick goes, and the floating glance's focus to the pane's button", () => {
    wide = picked = true;
    shell.dataset.sheet = "half";
    $("[data-floating-glance]").focus();
    esc();
    expect(calls).toEqual(["pick"]);
    expect(document.activeElement).toBe($("#pane-button"));
  });
  it("leaves a key something else handled, and Lines' own picks", () => {
    picked = true;
    shell.dataset.shortcut = "lines";
    shell.dataset.sheet = "half";
    esc();
    shell.dataset.shortcut = "bay";
    $("h3").addEventListener("keydown", (e) => e.preventDefault());
    $("h3").focus();
    esc();
    expect(calls).toEqual([]);
  });
});
