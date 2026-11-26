// @vitest-environment jsdom
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { createCorridor } from "../map/corridor";
import type { MapVehicle } from "../map/model";
import { mapStations } from "../map/server";
import { Preview } from "./Preview";
import { previewLines } from "./server";

const corridor = createCorridor(mapStations());
const lines = previewLines();
const doc = (props: Partial<Parameters<typeof Preview>[0]> = {}) =>
  new DOMParser().parseFromString(renderToString(createElement(Preview, { corridor, lines, bearing: 0, trains: [], ...props })), "image/svg+xml");
const T: MapVehicle = { train: 150, lat: 0, lon: 0, between: ["hillsdale", "belmont"], fraction: 0.4, asOf: "", provenance: "schedule", service: "local", direction: "sb", boarding: false };

describe("the first-paint preview", () => {
  it("draws every on-at-first system's lines and none for ferries or regional rail, Caltrain's last", () => {
    const paths = [...doc().querySelectorAll("path[data-system]")];
    expect(paths.filter((p) => p.getAttribute("data-system") !== "caltrain")).toHaveLength(lines.length);
    expect(paths.some((p) => ["ferry", "rail"].includes(p.getAttribute("data-system")!))).toBe(false);
    expect(paths.at(-1)!.getAttribute("data-system")).toBe("caltrain");
  });
  it("marks the 30 stations and says what it is", () => {
    const d = doc();
    expect(d.querySelectorAll("[data-station]")).toHaveLength(30);
    expect(d.querySelector("title")?.textContent).toMatch(/Caltrain/);
  });
  it("marks each train", () => {
    expect(doc({ trains: [T, { ...T, train: 522, service: "express" }] }).querySelectorAll("[data-train]")).toHaveLength(2);
  });
  it("frames San Francisco to San Jose Diridon, or one station's surroundings", () => {
    const box = (svg: Document) => svg.documentElement.getAttribute("viewBox")!.split(" ").map(Number);
    const [, , w, h] = box(doc());
    const [, , aw, ah] = box(doc({ focus: "palo-alto" }));
    expect(aw * ah).toBeLessThan((w * h) / 50);
  });
});
