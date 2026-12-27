/**
 * Why a pair has no train to show, from the timetable itself: none today but some on another day, none without a
 * change, or none at all. The words Plan, Timetable and Now share. It needs the schedule, so `lib/trips.ts` loads it
 * after hydration; islands import only its types.
 */
import { shiftDate, localParts, tripsOn, type PairSource } from "@caltrip/data";
import { nextWords, pairDays, quietWords, type ServiceDay } from "./service-days";

export type Pair = { from: string; to: string };
/** What the words need of a station: its name, and `unserved` when no train calls there. */
export type Named = { id: string; name: string; unserved?: string };
export type WhyNone = {
  kind: "another-day" | "change" | "none";
  title: string;
  body: string;
  /** With a change: the two trips it is made of, in order. */
  legs: Pair[];
  /** Both legs still have a train today. */
  legsToday: boolean;
};

/** Where South County's trains meet the rest of the line's: the one change this app names. */
export const CHANGE_AT = "san-jose-diridon";

/** `via` is San Jose Diridon's schedule, for the second leg; without it (offline) only the first leg's days are said. */
export function whyNone(src: PairSource, p: Pair, at: Date | string | number, stations: Named[], via?: PairSource | null): WhyNone {
  const name = (id: string) => stations.find((x) => x.id === id)?.name ?? id;
  const from = name(p.from), to = name(p.to), tz = src.timezone;
  const day = pairDays(src, p.from, p.to, at);
  if (day.ever) {
    return {
      kind: "another-day", legs: [], legsToday: false,
      title: `No ${day.quiet || !day.next ? "" : "more "}trains from ${from} to ${to} today`,
      body: `${day.quiet ? `No trains ${quietWords(day.quiet)}. ` : ""}${nextWords(day, at, tz)}`,
    };
  }
  const none: WhyNone = { kind: "none", legs: [], legsToday: false, title: `No trains from ${from} to ${to}`, body: "No direct train between them on any day of the published timetable." };
  const closed = [p.from, p.to].find((id) => stations.find((x) => x.id === id)?.unserved);
  if (closed) return { ...none, body: `${name(closed)} has no trains in the published timetable.` };
  // The change is only for the rest of the line and South County, never when San Jose Diridon is an end itself.
  if (p.from === CHANGE_AT || p.to === CHANGE_AT) return none;
  const first = pairDays(src, p.from, CHANGE_AT, at), second = via ? pairDays(via, CHANGE_AT, p.to, at) : undefined;
  if (!first.ever || (second && !second.ever)) return none;
  // Weekend-only Broadway and weekday-only South County never meet: no change makes that trip.
  if (via) {
    const today = localParts(at, tz).date;
    const together = Array.from({ length: 15 }, (_, k) => shiftDate(today, k)).some((d) => tripsOn(src, p.from, CHANGE_AT, d).length && tripsOn(via, CHANGE_AT, p.to, d).length);
    if (!together) return { ...none, body: `No direct train between them, and no day in the next two weeks has trains both to and from ${name(CHANGE_AT)} for this trip.` };
  }
  const leg = (a: string, b: string, d: ServiceDay | undefined) =>
    !d || d.today ? "" : ` ${name(a)} to ${name(b)}: no ${d.quiet ? `trains ${quietWords(d.quiet)}` : "more trains today"}. ${nextWords(d, at, tz)}`;
  return {
    kind: "change", title: `No direct train from ${from} to ${to}`,
    body: `Change at ${name(CHANGE_AT)}.${leg(p.from, CHANGE_AT, first)}${leg(CHANGE_AT, p.to, second)}`,
    legs: [{ from: p.from, to: CHANGE_AT }, { from: CHANGE_AT, to: p.to }], legsToday: first.today && second?.today !== false,
  };
}
