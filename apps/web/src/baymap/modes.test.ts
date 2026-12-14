// @vitest-environment jsdom
// Each map page ships with its own mode; loadModes brings the other three after hydration, each from its own import.
import { afterEach, describe, expect, it, vi } from "vitest";
import { area, AreaSheet } from "./area";
import { bay } from "./bay";
import { lines, LinesView } from "./lines/lines";
import { loaders, loadModes } from "./modes";
import { station, StationView } from "./station";

afterEach(() => vi.restoreAllMocks());

describe("loadModes", () => {
  it("brings the modes the page didn't ship with, and never imports its own again", async () => {
    const spy = { bay: vi.spyOn(loaders, "bay"), lines: vi.spyOn(loaders, "lines"), area: vi.spyOn(loaders, "area"), station: vi.spyOn(loaders, "station") };
    const m = await loadModes({ bay });
    expect(spy.bay).not.toHaveBeenCalled();
    expect(spy.lines).toHaveBeenCalledOnce();
    expect(spy.area).toHaveBeenCalledOnce();
    expect(spy.station).toHaveBeenCalledOnce();
    expect(m.bay).toBe(bay);
    // The very modules the other pages' entries import, so a mode is the same whichever way it arrived.
    expect(m.lines).toBe(lines);
    expect(m.lines?.LinesView).toBe(LinesView);
    expect(m.area).toBe(area);
    expect(m.area?.AreaSheet).toBe(AreaSheet);
    expect(m.station).toBe(station);
    expect(m.station?.StationView).toBe(StationView);
  });

  it("Lines' page brings the other three, Bay's pane among them", async () => {
    const spy = { bay: vi.spyOn(loaders, "bay"), lines: vi.spyOn(loaders, "lines") };
    const m = await loadModes({ lines });
    expect(spy.lines).not.toHaveBeenCalled();
    expect(spy.bay).toHaveBeenCalledOnce();
    expect(m).toEqual({ bay, lines, area, station });
  });

  it("a mode whose import fails is left absent, and the promise still resolves with the rest", async () => {
    vi.spyOn(loaders, "station").mockRejectedValue(new Error("offline"));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const m = await loadModes({ area });
    expect(m.station).toBeUndefined();
    expect(m.area).toBe(area);
    expect(m.bay).toBe(bay);
    expect(m.lines).toBe(lines);
    expect(warn).toHaveBeenCalledOnce();
  });

  it("every mode failing still resolves, with the page's own", async () => {
    vi.spyOn(loaders, "bay").mockRejectedValue(new Error("offline"));
    vi.spyOn(loaders, "lines").mockRejectedValue(new Error("offline"));
    vi.spyOn(loaders, "area").mockRejectedValue(new Error("offline"));
    vi.spyOn(console, "warn").mockImplementation(() => {});
    await expect(loadModes({ station })).resolves.toEqual({ station });
  });

  it("with every mode already here, it imports nothing", async () => {
    const spies = [vi.spyOn(loaders, "bay"), vi.spyOn(loaders, "lines"), vi.spyOn(loaders, "area"), vi.spyOn(loaders, "station")];
    await expect(loadModes({ bay, lines, area, station })).resolves.toEqual({ bay, lines, area, station });
    for (const spy of spies) expect(spy).not.toHaveBeenCalled();
  });
});
