// Wall-clock reading of an ISO moment in a time zone, for components that take `now`. Safe in islands.

/** "HH:MM" at `now` in `timeZone` ("2026-10-23T00:57:00Z", "America/Los_Angeles" → "17:57"). */
export const clockHHMM = (now: string, timeZone: string): string =>
  new Date(now).toLocaleTimeString("en-US", { timeZone, hourCycle: "h23", hour: "2-digit", minute: "2-digit" });
/** Minutes since local midnight at `now` in `timeZone` (17:57 → 1077). */
export const clockMinutes = (now: string, timeZone: string): number => {
  const [h, m] = clockHHMM(now, timeZone).split(":").map(Number);
  return h * 60 + m;
};
