// Formatting for the map, mirroring packages/ui/src/lib/format.ts on the kit branch (not merged yet).

/** "18:20" → { clock: "6:20", meridiem: "PM" }. GTFS hours past 23 wrap. */
export function splitClock(time: string): { clock: string; meridiem: "AM" | "PM" } {
  const [hRaw, mRaw = "0"] = time.split(":");
  const h = ((Number(hRaw) % 24) + 24) % 24;
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return { clock: `${h12}:${String(Number(mRaw)).padStart(2, "0")}`, meridiem: h < 12 ? "AM" : "PM" };
}

export function formatClock(time: string): string {
  const { clock, meridiem } = splitClock(time);
  return `${clock} ${meridiem}`;
}

/** Service-day seconds → "17:57". */
export function hhmmOf(seconds: number): string {
  const m = Math.floor(seconds / 60);
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

export function cx(...names: Array<string | false | null | undefined>): string {
  return names.filter(Boolean).join(" ");
}
