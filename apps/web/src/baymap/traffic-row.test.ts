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
  it("off: the switch, named for what it draws, and where it comes from; no key", () => {
    const html = row({ state: { kind: "off" }, on: false, onChange: () => {}, now: NOW });
    expect(html).toContain('role="switch"');
    expect(html).toContain('aria-checked="false"');
    expect(text(html)).toContain("Slow roads, cars only From TomTom");
    expect(text(html)).not.toContain("Crawling");
    expect(html).not.toContain("Traffic key");
  });
  it("on with a file: how old it is, and a key naming the four steps", () => {
    const html = row({ state: { kind: "on", file }, on: true, onChange: () => {}, now: NOW });
    expect(html).toContain('aria-checked="true"');
    expect(text(html)).toContain("From TomTom, 2 min ago");
    expect(html).toContain('aria-label="Traffic key"');
    for (const w of ["Slower than usual", "Much slower", "Crawling", "Closed"]) expect(text(html)).toContain(w);
    expect(html.match(/data-traffic-step=/g)).toHaveLength(4);
  });
  it("the note is said once, inside a polite live region, so a change in it is announced", () => {
    const d = new DOMParser().parseFromString(row({ state: { kind: "on", file }, on: true, onChange: () => {}, now: NOW }), "text/html");
    const live = d.querySelector("[aria-live='polite']")!;
    expect(live.textContent).toContain("From TomTom, 2 min ago");
    expect(text(d.body.innerHTML).match(/From TomTom, 2 min ago/g)).toHaveLength(1);
    expect(live.querySelector("[role=switch]")).not.toBeNull();
  });
  it("unavailable: says so, and the switch still works", () => {
    const html = row({ state: { kind: "unavailable" }, on: true, onChange: () => {}, now: NOW });
    expect(text(html)).toContain("Not available right now");
    expect(html).not.toMatch(/role="switch"[^>]*disabled/);
    expect(text(html)).not.toContain("Crawling");
  });
  it("without the live service: switched off and says why", () => {
    const html = row({ state: { kind: "off" }, on: false, onChange: () => {}, now: NOW, disabledNote: "Traffic needs the live service" });
    expect(html).toMatch(/role="switch"[^>]*disabled/);
    expect(text(html)).toContain("Traffic needs the live service");
  });
});
