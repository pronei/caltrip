// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { pageNetwork } from "../server";
import { SystemStations } from "./SystemStations";

const N = pageNetwork();
const doc = (system: Parameters<typeof SystemStations>[0]["system"]) => new DOMParser().parseFromString(renderToStaticMarkup(<SystemStations system={system} network={N} onStop={vi.fn()} />), "text/html");

describe("the stations of the one system on", () => {
  it("lists Muni by line in the key's order, each line's stops in the order it runs", () => {
    const d = doc("muni");
    expect(d.querySelector("h3")!.textContent).toBe("Muni Metro stations");
    const groups = [...d.querySelectorAll("details")];
    expect(groups.map((g) => g.querySelector("summary")!.textContent)).toEqual(["J23 stops", "K21 stops", "L25 stops", "M25 stops", "N32 stops", "T22 stops"]);
    const t = N.lines.find((l) => l.id === "muni:t")!;
    expect([...groups[5].querySelectorAll("li button")].map((b) => b.querySelectorAll(":scope > span")[1].firstElementChild!.textContent)).toEqual(t.stops.map((i) => N.stations[i].name));
  });
  it("a station says the other lines that stop there and the systems to change to, in words", () => {
    const d = doc("muni");
    const row = [...d.querySelectorAll("details")][0].querySelector("li button")!;
    expect(row.textContent).toBe("Embarcadero BART, Also K, L, M and N · Change for BART, Ferries");
    expect([...row.querySelectorAll("[data-arc]")].map((a) => a.getAttribute("data-arc"))).toEqual(["bart", "ferry"]);
    expect(row.getAttribute("type")).toBe("button");
    // A stop on one line with nothing to change to says only its name.
    const plain = [...d.querySelectorAll("li button")].find((b) => b.textContent === "Judah/La Playa/Ocean Beach");
    expect(plain).toBeTruthy();
  });
  it("works for every other system, and Caltrain has no list here", () => {
    for (const system of ["bart", "vta", "ferry", "rail"] as const) {
      const d = doc(system);
      expect(d.querySelectorAll("details").length, system).toBe(N.lines.filter((l) => l.system === system).length);
      expect(d.querySelectorAll("li button").length, system).toBe(N.lines.filter((l) => l.system === system).reduce((n, l) => n + l.stops.length, 0));
    }
    expect(doc("bart").body.textContent).toContain("Millbrae BART, Also Yellow · Change for Caltrain");
  });
});
