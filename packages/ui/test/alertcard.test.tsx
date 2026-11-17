// AlertCard's word (#119): the severity's word by default; `label` names what an alert is about when it isn't lateness.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AlertCard } from "../src";

const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

describe("AlertCard", () => {
  it("says the severity in words", () => {
    expect(text(renderToStaticMarkup(createElement(AlertCard, { severity: "minor", title: "Train 154 running 4 min late", body: "…" })))).toContain("Minor delay");
  });
  it("names an elevator outage instead of calling it a delay, keeping the severity's mark", () => {
    const html = renderToStaticMarkup(createElement(AlertCard, { severity: "minor", label: "Elevator", affectsYou: true, title: "Elevator out of service at San Mateo Station", body: "…" }));
    expect(text(html)).toContain("Your route · Elevator");
    expect(text(html)).not.toContain("delay");
    expect(html).toMatch(/class="[^"]*_minor_/);
  });
});
