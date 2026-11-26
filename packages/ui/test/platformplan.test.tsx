import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { PlatformPlan, type PlatformPlanProps } from "../src";

(globalThis as unknown as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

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

const P: PlatformPlanProps = {
  station: "Palo Alto",
  tracks: 2,
  trackLabels: { 1: "Northbound", 2: "Southbound" },
  platforms: [{ after: 0, label: "Northbound platform" }, { after: 2, label: "Southbound platform" }],
};
const show = (p: Partial<PlatformPlanProps>) => act(() => root.render(createElement(PlatformPlan, { ...P, ...p })));
const desc = () => host.querySelector("[data-desc]")?.textContent ?? "";
const status = () => host.querySelector('[role="status"]') as HTMLElement;

describe("PlatformPlan", () => {
  it("draws no train and no banner when given none", () => {
    show({});
    expect(host.querySelector("[data-train]")).toBeNull();
    expect(status()).not.toBeNull();
    expect(status().textContent).toBe("");
  });

  it("is one labelled image with a description of the whole plan", () => {
    show({});
    const img = host.querySelector('[role="img"]')!;
    const ids = img.getAttribute("aria-labelledby")!.split(" ");
    expect(ids.map((id) => document.getElementById(id)?.textContent).join(" ")).toContain("Palo Alto platform plan");
    expect(desc()).toContain("north to the right");
    expect(desc()).toContain("Side platform beside the Northbound track (Northbound platform)");
  });

  it("each state has its own drawing and its words", () => {
    const words = { arriving: "now arriving", "at-platform": "at the platform", departing: "now departing", next: "next" } as const;
    for (const status of ["arriving", "at-platform", "departing", "next"] as const) {
      show({ trains: [{ number: 522, service: "express", track: 2, direction: "sb", status, note: status === "next" ? "in 13 min" : undefined }] });
      const t = host.querySelector(`[data-train="522"]`)!;
      expect(t.getAttribute("data-status")).toBe(status);
      expect(desc()).toContain(words[status]);
    }
  });

  it("the old names still work", () => {
    show({ trains: [{ number: 151, service: "local", track: 1, status: "boarding", direction: "nb" }] });
    expect(host.querySelector("[data-train]")!.getAttribute("data-status")).toBe("at-platform");
    show({ trains: [{ number: 151, service: "local", track: 1, status: "departed", direction: "nb" }] });
    expect(host.querySelector("[data-train]")!.getAttribute("data-status")).toBe("departing");
  });

  it("a train's pill carries its number and its service's word", () => {
    show({ trains: [{ number: 522, service: "express", track: 2, direction: "sb", status: "arriving" }] });
    expect(host.querySelector("[data-train]")!.textContent).toContain("522");
    expect(host.querySelector("[data-train]")!.textContent).toContain("Express");
  });

  it("a next train is dashed and carries its note", () => {
    show({ trains: [{ number: 425, service: "limited", track: 1, direction: "nb", status: "next", note: "in 13 min, scheduled" }] });
    const t = host.querySelector("[data-train]")!;
    expect(t.textContent).toContain("425");
    expect(t.textContent).toContain("in 13 min, scheduled");
    expect(desc()).toContain("in 13 min, scheduled");
  });

  it("banners are one polite status region; the dot is decorative", () => {
    show({ banners: [{ state: "arriving", text: "Now arriving · Express 522 · southbound platform" }] });
    const r = status();
    expect(r.getAttribute("aria-live")).toBe("polite");
    expect(r.getAttribute("aria-atomic")).toBe("false");
    expect(r.textContent).toContain("Now arriving · Express 522 · southbound platform");
    expect(r.querySelector("[data-dot]")?.getAttribute("aria-hidden")).toBe("true");
  });

  it("re-rendering with the same banner text does not replace its node", () => {
    const banners = [{ state: "at-platform" as const, text: "At the platform · Express 522 · boards now, leaves 6:39 PM" }];
    show({ banners });
    const before = status().firstElementChild;
    show({ banners: [...banners] });
    expect(status().firstElementChild).toBe(before);
    show({ banners: [{ state: "departing", text: "Now departing · Express 522" }] });
    expect(status().firstElementChild).not.toBe(before);
  });

  it("a banner with an id keeps its node when its text changes within its state", () => {
    show({ banners: [{ id: "522", state: "at-platform", text: "At the platform · Express 522 · boards now, leaves 6:39 PM" }] });
    const before = status().firstElementChild;
    show({ banners: [{ id: "522", state: "at-platform", text: "At the platform · Express 522 · boards now, leaves 6:40 PM" }] });
    expect(status().firstElementChild).toBe(before);
    expect(before?.textContent).toContain("6:40 PM");
    show({ banners: [{ id: "522", state: "departing", text: "Now departing · Express 522" }] });
    expect(status().firstElementChild).not.toBe(before);
  });

  it("northbound is the mirror image of southbound", () => {
    const at = (direction: "nb" | "sb") => {
      show({ trains: [{ number: 1, service: "local", track: 1, direction, status: "arriving" }] });
      return parseFloat((host.querySelector("[data-train]") as HTMLElement).style.getPropertyValue("--at"));
    };
    const nb = at("nb"), sb = at("sb");
    expect(nb).toBeLessThan(0.5);
    expect(sb).toBeGreaterThan(0.5);
    expect(nb + sb).toBeCloseTo(1);
  });

  it("only an arriving train enters with Arrive; figures never fade", () => {
    show({ trains: [{ number: 522, service: "express", track: 2, direction: "sb", status: "arriving" }] });
    const t = host.querySelector("[data-train]")!;
    expect(t.className).toContain("ct-arrive-solid");
    expect(t.className).not.toMatch(/ct-(fade|depart|arrive)(\s|$)/);
    show({ trains: [{ number: 522, service: "express", track: 2, direction: "sb", status: "at-platform" }] });
    expect(host.querySelector("[data-train]")).toBe(t);
    expect(t.className).not.toContain("ct-arrive");
  });

  it("no element uses a raster image or an SVG pattern", () => {
    show({ closed: [0], closedTracks: [1], tunnelAt: 0.3, trains: [{ number: 522, service: "express", track: 2, status: "arriving" }] });
    expect(host.querySelector("image, img, pattern, canvas")).toBeNull();
    expect(host.innerHTML).not.toContain("url(data:image");
  });

  it("closures, tunnel and landmarks are drawn and described", () => {
    show({ closed: [0], closedTracks: [1], tunnelAt: 0.3, landmarks: [{ label: "Depot", side: "top", at: 0.2 }] });
    expect(desc()).toContain("closed");
    expect(desc()).toContain("tunnel");
    expect(desc()).toContain("Depot");
    expect(host.textContent).toContain("Depot");
  });
});
