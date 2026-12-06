import { describe, expect, it } from "vitest";
import { loadPane, PANE_KEY, paneAway, savePane } from "./paneState";

const throws = { getItem() { throw new Error("blocked"); }, setItem() { throw new Error("blocked"); } };

describe("the pane's place", () => {
  it("defaults to open, reads what was saved, and survives blocked storage", () => {
    expect(loadPane(undefined)).toBe("open");
    expect(loadPane({ getItem: () => "away" })).toBe("away");
    expect(loadPane({ getItem: () => "nonsense" })).toBe("open");
    expect(loadPane(throws)).toBe("open");
    expect(() => savePane(throws, "away")).not.toThrow();
  });
  it("saves the choice under its key, and reads it back", () => {
    const saved: Record<string, string> = {};
    savePane({ setItem: (k, v) => void (saved[k] = v) }, "away");
    expect(saved).toEqual({ [PANE_KEY]: "away" });
    expect(loadPane({ getItem: (k) => saved[k] ?? null })).toBe("away");
    expect(() => savePane(undefined, "open")).not.toThrow();
  });
  it("is only ever away from 900px", () => {
    expect(paneAway("away", 1440)).toBe(true);
    expect(paneAway("away", 900)).toBe(true);
    expect(paneAway("away", 899)).toBe(false);
    expect(paneAway("open", 1440)).toBe(false);
  });
});
