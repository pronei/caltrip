import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act, createElement, type ReactElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { ConnectionMark, connectionMarkSvg, MarkKey, TrainMark, type TrainMarkState } from "../src";

(globalThis as unknown as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

const hosts: HTMLElement[] = [];
function render(el: ReactElement) {
  const container = document.createElement("div");
  document.body.append(container);
  hosts.push(container);
  act(() => createRoot(container).render(el));
  return { container, getByText: (t: string) => [...container.querySelectorAll("*")].find((e) => e.textContent === t && !e.children.length) ?? null };
}
afterEach(() => {
  for (const h of hosts.splice(0)) h.remove();
});

const COLORS = { caltrain: "#15171c", bart: "#1e6fd9", vta: "#6d4bc3", muni: "#a8650a", ferry: "#124e78", rail: "#2f7a52", sacrt: "#a1337f", surface: "#ffffff", ink: "#15171c" };

describe("ConnectionMark", () => {
  it("draws one arc per system, in order", () => {
    const { container } = render(createElement(ConnectionMark, { systems: ["vta", "rail"], label: "San Jose Diridon: VTA light rail, regional rail" }));
    const arcs = [...container.querySelectorAll("[data-arc]")];
    expect(arcs).toHaveLength(2);
    expect(arcs.map((e) => e.getAttribute("data-arc"))).toEqual(["vta", "rail"]);
  });
  it("one system is a full ring, none is the plain mark", () => {
    expect(render(createElement(ConnectionMark, { systems: ["bart"] })).container.querySelector("circle[data-arc=bart]")).not.toBeNull();
    expect(render(createElement(ConnectionMark, {})).container.querySelectorAll("[data-arc]")).toHaveLength(0);
  });
  it("leaves a 16° gap between arcs, the first starting just after 12 o'clock", () => {
    const d = render(createElement(ConnectionMark, { systems: ["muni", "ferry"] })).container.querySelector("path[data-arc=muni]")!.getAttribute("d")!;
    // Starts 8° clockwise of the top: x a little right of the centre, y near the top of the ring.
    const [x, y] = d.slice(1).split(/[ A]/).map(Number);
    expect(x).toBeGreaterThan(14);
    expect(y).toBeLessThan(4);
  });
  it("Express makes the inner mark larger and its ring heavier", () => {
    const inner = (express: boolean) => render(createElement(ConnectionMark, { express })).container.querySelector("[data-inner]")!;
    expect(Number(inner(true).getAttribute("r"))).toBeGreaterThan(Number(inner(false).getAttribute("r")));
    expect(Number(inner(true).getAttribute("stroke-width"))).toBeGreaterThan(Number(inner(false).getAttribute("stroke-width")));
  });
  it("the markup helper draws the same arcs with the colours it is given", () => {
    const svg = connectionMarkSvg(["bart", "muni"], COLORS);
    expect(svg.match(/data-arc=/g)).toHaveLength(2);
    expect(svg).toContain(COLORS.bart);
    expect(svg).toContain(COLORS.muni);
    expect(svg).toMatch(/^<svg [^>]*width="28"/);
    expect(connectionMarkSvg([], COLORS, { size: 40 })).toMatch(/width="40"/);
  });
  it("a mark alone carries hidden text; beside a name it is decorative", () => {
    expect(render(createElement(ConnectionMark, { systems: ["bart"], label: "Connects to BART" })).getByText("Connects to BART")).toBeTruthy();
    expect(render(createElement(ConnectionMark, { systems: ["bart"] })).container.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
  });
});

describe("TrainMark", () => {
  it("each train state is told apart without colour", () => {
    const shape = (st: TrainMarkState) => {
      const el = render(createElement(TrainMark, { state: st })).container.querySelector("[data-state]")!;
      // The drawing alone: element names and geometry, not the state's name or its colour classes.
      return [...el.querySelectorAll("circle,path")].map((c) => `${c.tagName}:${c.getAttribute("r") ?? c.getAttribute("d")}:${c.getAttribute("data-part")}`).join("|");
    };
    expect(new Set((["reported", "ageing", "estimated", "timetable", "picked"] as const).map(shape)).size).toBe(5);
  });
  it("moving adds a tail", () => {
    expect(render(createElement(TrainMark, { state: "reported" })).container.querySelector("[data-part=tail]")).toBeNull();
    expect(render(createElement(TrainMark, { state: "reported", moving: true })).container.querySelector("[data-part=tail]")).not.toBeNull();
  });
  it("is decorative: the key beside it says what it means", () => {
    expect(render(createElement(TrainMark, { state: "picked", system: "bart" })).container.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
  });
  it("a line's own colour reaches every state's parts, over the system's", () => {
    const css = readFileSync(resolve(process.cwd(), "src/components/TrainMark/TrainMark.module.css"), "utf8");
    const reads = (cls: string) => new RegExp(`\\.${cls}\\s*\\{[^}]*var\\(--ct-tmk\\)`).test(css);
    const partClass: Record<string, string[]> = { dot: ["dot"], halo: ["halo", "haloSoft"], soft: ["soft"], hollow: ["hollow"], ring: ["ring"], tail: ["tail"] };
    for (const st of ["reported", "ageing", "estimated", "timetable", "picked"] as const) {
      const root = render(createElement(TrainMark, { state: st, system: "bart", color: "#339933", moving: true })).container.querySelector<HTMLElement>("[data-state]")!;
      // Set inline on the root, so it wins over the system class's token.
      expect(root.style.getPropertyValue("--ct-tmk")).toBe("#339933");
      const parts = [...root.querySelectorAll("[data-part]")].map((p) => p.getAttribute("data-part")!);
      expect(parts.length).toBeGreaterThan(1);
      // Every part the state draws is painted from --ct-tmk.
      for (const p of parts) expect(partClass[p].some(reads), `${st}: ${p}`).toBe(true);
    }
  });
  it("without a colour nothing changes", () => {
    const root = render(createElement(TrainMark, { state: "reported", system: "bart" })).container.querySelector<HTMLElement>("[data-state]")!;
    expect(root.getAttribute("style")).toBeNull();
  });
});

describe("MarkKey", () => {
  it("a key is a labelled region with a heading and a list", () => {
    const { container } = render(createElement(MarkKey, { title: "Trains", items: [{ mark: createElement(TrainMark, { state: "reported" }), label: "Just reported" }, { mark: createElement(TrainMark, { state: "timetable" }), label: "From the timetable", detail: "No live position" }] }));
    const region = container.querySelector("section[aria-label='Trains']")!;
    expect(region).not.toBeNull();
    expect(region.querySelector("h3")?.textContent).toBe("Trains");
    expect([...region.querySelectorAll("li")].map((li) => li.textContent)).toEqual(["Just reported", "From the timetableNo live position"]);
  });
});
