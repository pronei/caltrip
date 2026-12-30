import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SavedTrip, type SavedTripProps } from "../src";

// SavedTrip/preview.html's evening trip.
const evening: SavedTripProps = {
  from: "San Francisco", to: "Palo Alto", train: 526, service: "express", departs: "18:20", arrives: "18:59",
  stops: [
    { name: "22nd Street", time: "18:24" }, { name: "South San Francisco", time: "18:32" }, { name: "Millbrae", time: "18:38" },
    { name: "San Mateo", time: "18:43" }, { name: "Hillsdale", time: "18:46" }, { name: "Redwood City", time: "18:53" },
    { name: "Palo Alto", time: "18:59", isYours: true },
  ],
  track: 6, fare: "$8.50", delayMinutes: 0, now: new Date("2026-10-23T00:57:00Z"), source: "illustrative",
  alsoLeaving: [{ train: 154, service: "local", departs: "18:25", arrives: "19:14", delayMinutes: 4, minutesUntil: 28, href: "#154" }],
};
const html = (el: React.ReactElement) => {
  const host = document.createElement("div");
  host.innerHTML = renderToString(el);
  return host;
};

describe("SavedTrip", () => {
  it("has no inset: the train, the two stops, the disclosure and the footer are the card's own children", () => {
    const root = html(<SavedTrip {...evening} />).querySelector("section")!;
    for (const part of ["train", "from", "to", "stops", "leaves"]) expect(root.querySelector(`:scope > [data-part="${part}"]`)).not.toBeNull();
    expect(root.querySelector('[data-part="from"]')!.textContent).toContain("San Francisco");
    expect(root.querySelector('[data-part="to"]')!.textContent).toContain("Palo Alto");
    expect(root.querySelector('[data-part="leaves"]')!.textContent).toContain("Leaves in 23 min");
  });
  it("reads in the trip's order, whichever way it is laid out", () => {
    const parts = [...html(<SavedTrip {...evening} />).querySelectorAll("[data-part]")].map((x) => x.getAttribute("data-part"));
    expect(parts).toEqual(["train", "from", "stops", "to", "leaves"]);
  });
  it("heads Also leaving with the label style, not capitals of its own", () => {
    expect(html(<SavedTrip {...evening} />).querySelector("h2")!.className).toContain("ct-text-label");
  });
});
