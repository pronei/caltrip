import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SYSTEMS } from "@caltrip/data/network";
import type { StationsList } from "../lib/stationsList";
import { SystemChips } from "./SystemChips";

const list: StationsList = {
  built: "2026-12-21", systems: [...SYSTEMS], prefix: "",
  stations: [{ id: "millbrae", system: "caltrain", name: "Millbrae", href: "#", change: [] }, { id: "muni:a", system: "muni", name: "Embarcadero", href: "#", change: [] }],
  lines: [{ id: "caltrain", system: "caltrain", label: "Caltrain", said: "Caltrain", color: "", ends: "", stops: [0] }, { id: "muni:n", system: "muni", label: "N", said: "Muni N", color: "", ends: "", stops: [1] }],
};
const chips = (q = "") => renderToStaticMarkup(<SystemChips list={list} filter={{ q, system: "muni", off: new Set() }} empty={["ferry"]} onSystem={() => {}} />).match(/<button.*?<\/button>/g)!;

describe("SystemChips", () => {
  it("names a system with its count and its own noun, one of it in the singular", () => {
    expect(chips()[4]).toContain('aria-label="Muni Metro, 1 stop"');
    expect(chips()[4]).toContain('aria-pressed="true"');
    expect(chips("zzz")[4]).toContain('aria-label="Muni Metro, 0 stops"');
  });
  it("a system with no lines in this week's data is disabled and says so", () => {
    expect(chips()[5]).toContain("disabled");
    expect(chips()[5]).toMatch(/Not in this week('|&#x27;)s data/);
    expect(chips()[1]).not.toContain("disabled=");
  });
});
