import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { LINE_STRIP_HEIGHT, LineStrip, LineStripKey, lineWhere, trainSentence, type LineStripStation, type LineStripTrain } from "../src";

(globalThis as unknown as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

const stations: LineStripStation[] = [
  { id: "san-francisco", name: "San Francisco", offset: 0, express: true },
  { id: "millbrae", name: "Millbrae", offset: 0.176, express: true },
  { id: "san-mateo", name: "San Mateo", offset: 0.2298, express: true },
  { id: "palo-alto", name: "Palo Alto", offset: 0.3914, express: true },
  { id: "menlo-park", name: "Menlo Park", offset: 0.3748 },
  { id: "gilroy", name: "Gilroy", offset: 1 },
];
const trains: LineStripTrain[] = [
  { train: 513, offset: 0.2, direction: "sb", service: "express", provenance: "live", delayMinutes: 4 },
  { train: 138, offset: 0.3, direction: "nb", service: "local", provenance: "schedule" },
];

let host: HTMLElement;
let root: Root;
beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});
const render = (props: Partial<Parameters<typeof LineStrip>[0]> = {}) =>
  act(() => root.render(createElement(LineStrip, { stations, trains, trip: { from: "san-francisco", to: "palo-alto" }, ...props })));

describe("LineStrip", () => {
  it("says where a train is in the order it meets the stations", () => {
    expect(lineWhere(stations, 0.2, "sb")).toBe("between Millbrae and San Mateo");
    expect(lineWhere(stations, 0.2, "nb")).toBe("between San Mateo and Millbrae");
    expect(lineWhere(stations, 0.3914, "nb")).toBe("at Palo Alto");
  });

  it("says each train in words: service, number, direction, where, how late and where the position came from", () => {
    expect(trainSentence(trains[0], stations)).toBe("Express 513 southbound, between Millbrae and San Mateo, 4 min late, live from 511.");
    expect(trainSentence(trains[1], stations)).toBe("Local 138 northbound, between Menlo Park and San Mateo, estimated from the timetable.");
    expect(trainSentence({ ...trains[1], where: "at Hillsdale" }, stations, { schedule: "from the timetable" })).toBe("Local 138 northbound, at Hillsdale, from the timetable.");
    expect(trainSentence({ ...trains[1], train: 822, serviceName: "South County" }, stations)).toMatch(/^South County 822 northbound/);
  });

  it("says a position estimated from 511's stop times is one, and draws it hollow (#122)", () => {
    const est: LineStripTrain = { ...trains[0], train: 162, service: "local", delayMinutes: undefined, estimated: true };
    expect(trainSentence(est, stations)).toBe("Local 162 southbound, between Millbrae and San Mateo, estimated from 511's stop times.");
    expect(trainSentence(est, stations, { estimated: "estimated from the recording's stop times" })).toMatch(/estimated from the recording's stop times\.$/);
    render({ trains: [est] });
    const mark = [...host.querySelectorAll("[class*='train']")].find((el) => /\b_?train/.test(el.className) && !el.className.includes("Chip"))!;
    expect(mark.className).toMatch(/hollow/);
  });

  it("hides the drawing and lists the trains and the stations as links", () => {
    render();
    const drawing = host.querySelector("[aria-hidden='true']")!;
    expect(drawing.textContent).toContain("Southbound");
    expect(drawing.querySelectorAll("a").length).toBe(stations.length);
    for (const a of drawing.querySelectorAll("a")) expect(a.getAttribute("tabindex")).toBe("-1");
    const items = [...host.querySelectorAll("ol li")].map((li) => li.textContent);
    expect(items).toEqual([
      "Express 513 southbound, between Millbrae and San Mateo, 4 min late, live from 511.",
      "Local 138 northbound, between Menlo Park and San Mateo, estimated from the timetable.",
    ]);
    const links = [...host.querySelectorAll<HTMLAnchorElement>("ul[aria-label] a")];
    expect(links.map((a) => a.textContent)).toContain("Palo Alto, Express stop, where your trip ends");
    expect(links[0].getAttribute("href")).toBe("/stations/san-francisco");
    expect(links.every((a) => a.getAttribute("tabindex") === null)).toBe(true);
  });

  it("draws timetable positions hollow and live ones solid, and names the rider's trip", () => {
    render();
    const marks = [...host.querySelectorAll("[class*='train']")].filter((el) => /\b_?train/.test(el.className) && !el.className.includes("Chip"));
    expect(marks.some((el) => /solid/.test(el.className))).toBe(true);
    expect(marks.some((el) => /hollow/.test(el.className))).toBe(true);
    expect(host.textContent).toContain("Your trip");
    expect(host.textContent).toContain("San Francisco");
    expect(host.textContent).toContain("Gilroy");
  });

  it("says nothing about trains until they are given, and says so when there are none", () => {
    render({ trains: undefined });
    expect(host.querySelector("ol")).toBeNull();
    render({ trains: [] });
    expect(host.querySelector("ol li")!.textContent).toBe("No trains on the line right now.");
  });

  it("puts an alert's word and glyph at its station, and in the station's link", () => {
    render({ alerts: [{ stationId: "millbrae", label: "Delays" }] });
    expect(host.querySelector("[aria-hidden='true']")!.textContent).toContain("Delays");
    expect([...host.querySelectorAll("ul[aria-label] a")].some((a) => a.textContent === "Millbrae, Express stop, Delays")).toBe(true);
  });

  it("is the same height on the server as after hydration", () => {
    const html = renderToString(createElement(LineStrip, { stations, trip: { from: "san-francisco", to: "palo-alto" } }));
    expect(html).toContain(`height:${LINE_STRIP_HEIGHT}px`);
    render();
    expect((host.firstElementChild as HTMLElement).style.height).toBe(`${LINE_STRIP_HEIGHT}px`);
  });

  it("leaves a train number off when there is no room, but keeps its mark and its sentence", () => {
    const crowd: LineStripTrain[] = [0.3, 0.301, 0.302].map((offset, i) => ({ train: 100 + i, offset, direction: "sb", service: "local", provenance: "schedule" }));
    render({ trains: crowd, width: 300 });
    const drawing = host.querySelector("[aria-hidden='true']")!;
    expect(drawing.textContent).toContain("100");
    expect(drawing.textContent).toContain("101");
    expect(drawing.textContent).not.toContain("102");
    expect(host.querySelectorAll("ol li").length).toBe(3);
  });

  it("has a key that says solid against hollow in words", () => {
    act(() => root.render(createElement(LineStripKey, { solidLabel: "Live from 511", hollowLabel: "From the timetable" })));
    expect(host.textContent).toContain("Live from 511");
    expect(host.textContent).toContain("From the timetable");
    expect(host.textContent).toContain("Your trip");
    expect(host.firstElementChild!.getAttribute("aria-hidden")).toBe("true");
  });

  describe("the hover name sits over its station (#162)", () => {
    const line: LineStripStation[] = [
      { id: "san-francisco", name: "San Francisco", offset: 0, express: true },
      { id: "broadway", name: "Broadway", offset: 0.1973 },
      { id: "burlingame", name: "Burlingame", offset: 0.2117 },
      { id: "san-mateo", name: "San Mateo", offset: 0.2298, express: true },
      { id: "morgan-hill", name: "Morgan Hill", offset: 0.8711 },
      { id: "san-martin", name: "San Martin", offset: 0.9201 },
      { id: "gilroy", name: "Gilroy", offset: 1 },
    ];
    // A bubble's `left` is read against its pointer cell, so it must be a share of that cell, never a calc() of strip terms.
    const bubbleLeft = (name: string) => {
      const cell = [...host.querySelectorAll<HTMLElement>("a[tabindex='-1']")].find((a) => a.textContent === name)!;
      return (cell.firstElementChild as HTMLElement).style.left;
    };
    const share = (a: number, o: number, b: number) => `${Math.round(((o - a) / (b - a)) * 100000) / 1000}%`;

    it("a sparse stretch: San Martin sits 38% along its cell, not at the strip's 92%", () => {
      render({ stations: line, trains: [], trip: undefined });
      expect(bubbleLeft("San Martin")).toBe(share((0.8711 + 0.9201) / 2, 0.9201, (0.9201 + 1) / 2));
      expect(bubbleLeft("San Martin")).toBe("38.014%");
      expect(bubbleLeft("Morgan Hill")).toMatch(/^[\d.]+%$/);
    });

    it("a dense stretch: Burlingame between Broadway and San Mateo", () => {
      render({ stations: line, trains: [], trip: undefined });
      expect(bubbleLeft("Burlingame")).toBe(share((0.1973 + 0.2117) / 2, 0.2117, (0.2117 + 0.2298) / 2));
      expect(bubbleLeft("Burlingame")).toMatch(/^[\d.]+%$/);
    });

    it("the terminals sit PAD in from the strip's edge, which is the cell's edge", () => {
      render({ stations: line, trains: [], trip: undefined });
      expect(bubbleLeft("San Francisco")).toBe("10px");
      expect(bubbleLeft("Gilroy")).toBe("calc(100% - 10px)");
    });
  });

  describe("an alert is never shown by colour alone (#165)", () => {
    const crowd: LineStripStation[] = [
      { id: "san-francisco", name: "San Francisco", offset: 0, express: true },
      { id: "a", name: "Alpha", offset: 0.5 },
      { id: "b", name: "Bravo", offset: 0.51 },
      { id: "c", name: "Charlie", offset: 0.52 },
      { id: "d", name: "Delta", offset: 0.53 },
      { id: "gilroy", name: "Gilroy", offset: 1 },
    ];
    const alerts = [{ stationId: "a", label: "Delays" }, { stationId: "b", label: "Elevator out" }, { stationId: "c", label: "Closed" }];
    const stops = () => [...host.querySelectorAll<HTMLElement>("[class*='stop']:not([class*='stopGlyph']):not(a)")].filter((el) => el.tagName === "SPAN" && el.style.top);
    const labelTexts = () => [...host.querySelectorAll("[class*='label']")].map((el) => el.textContent);

    it("the alert's label takes its place before the rider's station name", () => {
      render({ stations: crowd, trains: [], trip: { from: "a", to: "gilroy" }, alerts: [{ stationId: "a", label: "Delays" }] });
      const texts = labelTexts();
      expect(texts).toContain("Delays");
      // Alpha's name wants the same spot; the alert holds row 1, so Alpha's name has the second row or is left off.
      const row = (t: string) => (host.querySelectorAll<HTMLElement>("[class*='label']") && [...host.querySelectorAll<HTMLElement>("[class*='label']")].find((el) => el.textContent === t)!.style.top);
      expect(row("Delays")).toBe("178px");
    });

    it("a stop whose alert label has no room gets the kit's alert glyph on the line, and a labelled one does not", () => {
      render({ stations: crowd, trains: [], trip: undefined, alerts: [...alerts, { stationId: "d", label: "Suspended" }] });
      const placed = alerts.concat({ stationId: "d", label: "Suspended" }).filter((a) => labelTexts().includes(a.label));
      const dropped = alerts.concat({ stationId: "d", label: "Suspended" }).filter((a) => !labelTexts().includes(a.label));
      expect(dropped.length).toBeGreaterThan(0);
      const glyphOn = (id: string) => {
        const st = crowd.findIndex((c) => c.id === id);
        return stops()[st]?.querySelector("svg") !== null;
      };
      for (const a of dropped) expect(glyphOn(a.stationId), `${a.stationId} lost its label and needs a glyph`).toBe(true);
      for (const a of placed) expect(glyphOn(a.stationId), `${a.stationId} has its label`).toBe(false);
      // The words are still in the hidden station list.
      for (const a of dropped) expect(host.querySelector(".ct-sr")!.parentElement!.textContent).toContain(a.label);
    });

    it("a stop with no alert never gets the glyph", () => {
      render({ stations: crowd, trains: [], trip: undefined, alerts: [] });
      expect(host.querySelectorAll("svg[class*='stopGlyph']").length).toBe(0);
    });
  });
});
