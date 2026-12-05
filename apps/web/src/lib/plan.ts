/**
 * 511's values over Plan's options, and which of them show. Pure and tiny: it is in the page's first script, so
 * everything that needs the schedule stays in `lib/trips.ts`, loaded after hydration, and what only an open row needs
 * (`lib/compare.ts`) is loaded with it. How far back the options reach for late trains is the station board's
 * `LATE_SLACK` (`lib/board.ts`), used by `lib/trips.ts`.
 */

import type { LiveAlert, LiveDeparture, StationView } from "@caltrip/data/live/browser";
import type { Pair, PlanOption } from "./trips";

export type Status = "scheduled" | "boarding" | "departed" | "cancelled";
/** An option with what 511 says of it: `live` is whether it said anything; `delay` is minutes late (scenario: the fixture's). */
export type Row = { o: PlanOption; status: Status; delay?: number; live: boolean };

/** 511's departure for this run, matched on train and scheduled instant (as `lib/board.ts` does). */
export const departureFor = (o: Pick<PlanOption, "train" | "departsAt">, view: StationView | null | undefined): LiveDeparture | undefined =>
  view?.departures.find((d) => d.train === o.train && Date.parse(d.scheduledAt) === o.departsAt && d.provenance !== "schedule");

/**
 * The rows at `now`, in scheduled order (nothing is re-sorted): each option with 511's delay and status where it has
 * them. A late train stays until it leaves, a cancelled one until its scheduled time (struck through, in words), and one
 * 511 says departed goes at once. With no live view a train goes when its scheduled time passes. At most `limit` rows.
 */
export function overlay(pool: PlanOption[], view: StationView | null, now: number, limit = 5): Row[] {
  const rows: Row[] = [];
  for (const o of pool) {
    const d = departureFor(o, view);
    const delay = d ? (d.delayMinutes ?? (d.expectedAt ? Math.round((Date.parse(d.expectedAt) - o.departsAt) / 60_000) : undefined)) : o.delayMinutes;
    const status: Status = d?.status ?? "scheduled";
    const leaves = d?.expectedAt ? Date.parse(d.expectedAt) : o.departsAt + (delay ?? 0) * 60_000;
    // Still to go: on or after its scheduled time, or (running late) not yet at its expected one and not gone.
    const kept = o.departsAt >= now || (status === "scheduled" || status === "boarding") && leaves >= now;
    if (kept) rows.push({ o, status, delay, live: Boolean(d) });
  }
  return rows.slice(0, limit);
}

/**
 * Why a row has left the list, for the one sentence a screen reader hears when focus was in it (#150): 511 said the
 * train left, or (no word from 511, or a late train past its expected time) its departure time has passed.
 */
export const goneWhy = (o: Pick<PlanOption, "train" | "departsAt">, view: StationView | null | undefined, from: string): string =>
  departureFor(o, view)?.status === "departed" ? `511 says the ${o.train} has left ${from}, so it's no longer listed.` : `The ${o.train}'s departure time has passed, so it's no longer listed.`;

/** The view's alerts that name this train or either of the rider's stations. */
export const alertsFor = (o: Pick<PlanOption, "train">, p: Pair, view: StationView | null | undefined): LiveAlert[] =>
  view?.alerts.filter((a) => a.affects.trainNumbers.includes(o.train) || a.affects.stationIds.includes(p.from) || a.affects.stationIds.includes(p.to)) ?? [];

/**
 * The Cadence strip's label: how many trains in the hour and how far apart, which the rows under it don't say (they
 * have the times). Undefined with none, so the strip says what it says.
 */
export function cadenceNote(trains: { departsAt: number }[], now: number): string | undefined {
  const at = trains.map((x) => (x.departsAt - now) / 60_000).filter((m) => m >= 0 && m <= 60).sort((a, b) => a - b);
  if (!at.length) return undefined;
  if (at.length === 1) return "1 train";
  const gaps = at.slice(1).map((m, i) => Math.round(m - at[i]!));
  const lo = Math.min(...gaps), hi = Math.max(...gaps);
  return `${at.length} trains, ${hi - lo <= 1 ? `every ${Math.round(gaps.reduce((a, b) => a + b, 0) / gaps.length)} min` : `${lo} to ${hi} min apart`}`;
}
