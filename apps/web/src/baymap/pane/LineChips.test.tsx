// @vitest-environment jsdom
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { chipsLabel, LineChips } from "./LineChips";

const BART = [
  { id: "bart:blue", name: "Blue", color: "#0099cc" },
  { id: "bart:green", name: "Green", color: "#339933" },
];

function doc(html: string): Document {
  return new DOMParser().parseFromString(`<body>${html}</body>`, "text/html");
}

describe("LineChips", () => {
  it("a group named for the system, one pressed chip a drawn line, named with its system and whether it is shown", () => {
    const d = doc(renderToString(<LineChips system="bart" name="BART" lines={BART} drawn={(id) => id !== "bart:green"} onLine={() => {}} />));
    const group = d.querySelector("[role=group]")!;
    expect(group.getAttribute("aria-label")).toBe("BART lines on the map");
    const chips = [...group.querySelectorAll("button")];
    expect(chips.map((b) => b.textContent)).toEqual(["Blue", "Green"]);
    expect(chips.map((b) => b.getAttribute("aria-pressed"))).toEqual(["true", "false"]);
    expect(chips.map((b) => b.getAttribute("aria-label"))).toEqual(["BART Blue line, shown", "BART Green line, hidden"]);
    // The dot is the line's own colour; the words never sit on it.
    expect(chips[0].getAttribute("style")).toContain("#0099cc");
  });
  it("labels the ferries' group by routes, and each chip by its route's short name", () => {
    expect(chipsLabel("ferry", "Ferries")).toBe("Ferry routes on the map");
    const d = doc(renderToString(<LineChips system="ferry" name="Ferries" lines={[{ id: "ferry:lssf", name: "Larkspur - San Francisco Ferry", color: "#cc3333" }]} drawn={() => true} onLine={() => {}} />));
    expect(d.querySelector("button")!.textContent).toBe("Larkspur");
    expect(d.querySelector("button")!.getAttribute("aria-label")).toBe("Larkspur ferry, shown");
  });
  it("a press asks for the line the other way", async () => {
    const { createRoot } = await import("react-dom/client");
    const { act } = await import("preact/test-utils");
    const onLine = vi.fn();
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    act(() => root.render(<LineChips system="bart" name="BART" lines={BART} drawn={(id) => id === "bart:blue"} onLine={onLine} />));
    const [blue, green] = host.querySelectorAll("button");
    act(() => blue.click());
    act(() => green.click());
    expect(onLine.mock.calls).toEqual([["bart:blue", false], ["bart:green", true]]);
    act(() => root.unmount());
    host.remove();
  });
});
