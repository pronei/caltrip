// @vitest-environment jsdom
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { parseTraffic, type TrafficFile } from "./traffic";
import { TrafficRow } from "./TrafficRow";

const row = (p: Parameters<typeof TrafficRow>[0]) => renderToString(createElement(TrafficRow, p));

const file = parseTraffic({
  type: "FeatureCollection", asOf: "2026-11-26T16:45:00Z", source: "tomtom", attribution: "© TomTom",
  features: [{ type: "Feature", properties: { step: 2 }, geometry: { type: "MultiLineString", coordinates: [[[-122.3, 37.5], [-122.29, 37.49]]] } }],
}) as TrafficFile;
const NOW = Date.parse("2026-11-26T16:47:10Z");
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

describe("TrafficRow", () => {
  it("off: the switch and its description, no key and no note", () => {
    const html = row({ state: { kind: "off" }, on: false, onChange: () => {}, now: NOW });
    expect(html).toContain('role="switch"');
    expect(html).toContain('aria-checked="false"');
    expect(text(html)).toContain("Traffic");
    expect(text(html)).toContain("Slow roads, cars only");
    expect(text(html)).not.toContain("Crawling");
    expect(text(html)).not.toContain("TomTom");
  });
  it("on with a file: where it is from and how old, and a key naming the four steps", () => {
    const html = row({ state: { kind: "on", file }, on: true, onChange: () => {}, now: NOW });
    expect(html).toContain('aria-checked="true"');
    expect(text(html)).toContain("Traffic from TomTom, 2 min ago");
    for (const w of ["Slower than usual", "Much slower", "Crawling", "Closed"]) expect(text(html)).toContain(w);
    expect(html.match(/data-traffic-step=/g)).toHaveLength(4);
  });
  it("unavailable: says so, and the switch still works", () => {
    const html = row({ state: { kind: "unavailable" }, on: true, onChange: () => {}, now: NOW });
    expect(text(html)).toContain("Traffic isn't available right now");
    expect(html).not.toMatch(/role="switch"[^>]*disabled/);
    expect(text(html)).not.toContain("Crawling");
  });
  it("without the live service: switched off and says why", () => {
    const html = row({ state: { kind: "off" }, on: false, onChange: () => {}, now: NOW, disabledNote: "Traffic needs the live service" });
    expect(html).toMatch(/role="switch"[^>]*disabled/);
    expect(text(html)).toContain("Traffic needs the live service");
  });
});
