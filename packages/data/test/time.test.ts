import { describe, expect, it } from "vitest";
import { addMinutes, formatTime, fromMinutes, localParts, serviceTimeToEpoch, toLocalIso, toWallClock } from "../src/time.ts";

describe("time", () => {
  it("reads a moment as Pacific local time", () => {
    expect(localParts("2026-10-23T00:57:00Z")).toMatchObject({ date: "2026-10-22", weekday: 3, minutes: 17 * 60 + 57 });
  });

  it("wraps service-day times for display", () => {
    expect(toWallClock("24:38")).toBe("00:38");
    expect(addMinutes("23:58", 4)).toBe("24:02");
    expect(formatTime("18:20")).toBe("6:20");
    expect(formatTime("24:38", { meridiem: true })).toBe("12:38 AM");
    expect(formatTime("12:05", { meridiem: true })).toBe("12:05 PM");
  });

  it("rounds a fraction of a minute to the nearest whole minute, carrying into the hour", () => {
    expect(fromMinutes(1100)).toBe("18:20");
    expect(fromMinutes(1100.4)).toBe("18:20");
    // Half a minute or more before the hour is the hour, never minute 60.
    expect(fromMinutes(119.6)).toBe("02:00");
    expect(fromMinutes(1439.5)).toBe("24:00");
    expect(addMinutes("17:59", 0.75)).toBe("18:00");
  });

  it("measures service-day times from noon minus 12 h, across the DST change", () => {
    expect(new Date(serviceTimeToEpoch("2026-10-22", "18:20")).toISOString()).toBe("2026-10-23T01:20:00.000Z");
    // Clocks fall back on Sunday, November 1, 2026: noon is PST, so "00:00" lands at 1:00 AM PDT, an hour after wall-clock midnight.
    expect(new Date(serviceTimeToEpoch("2026-11-01", "12:00")).toISOString()).toBe("2026-11-01T20:00:00.000Z");
    expect(new Date(serviceTimeToEpoch("2026-11-01", "00:00")).toISOString()).toBe("2026-11-01T08:00:00.000Z");
  });

  it("writes ISO strings with the local offset", () => {
    expect(toLocalIso(Date.parse("2026-10-23T00:57:00Z"))).toBe("2026-10-22T17:57:00-07:00");
    expect(toLocalIso(Date.parse("2026-12-05T20:00:00Z"))).toBe("2026-12-05T12:00:00-08:00");
  });
});
