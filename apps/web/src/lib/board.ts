/**
 * A station's departures at any moment, from its origin file (/schedule/<id>.json): the published schedule with
 * the live service's values laid over it where it has them. Pure, so islands (lazily) and tests share it.
 */
import { localParts, runsOn, serviceTimeToEpoch, shiftDate, type DepartureStatus, type Direction, type PairSource, type Provenance, type Service } from "@caltrip/data";
import type { LiveDeparture, StationView } from "@caltrip/data/live/browser";

export { boardHeading } from "./board-heading";

export interface BoardRow {
  train: number;
  service: Service;
  direction: Direction;
  /** The service day ("2026-10-22"); after-midnight trains belong to the day before. */
  serviceDate: string;
  /** Service-day "HH:MM" ("24:05" past midnight). */
  departs: string;
  /** Epoch ms of the scheduled departure. */
  departsAt: number;
  /** Station id of the train's last stop. */
  destination: string;
  status: DepartureStatus;
  delayMinutes?: number;
  /** Epoch ms 511 expects it to leave. */
  expectedAt?: number;
  provenance: Provenance;
}

/**
 * The trains leaving `station` from `back` minutes before `at` to `ahead` after it, by the schedule, in order.
 * `slack` reaches further back for trains that may still be late (`liveBoard` then applies the window again).
 */
export function boardAt(src: PairSource, station: string, at: Date | number, back = 10, ahead = 90, slack = 0): BoardRow[] {
  const t = new Date(at).getTime();
  const today = localParts(t, src.timezone).date;
  const out: BoardRow[] = [];
  for (const k of [-1, 0, 1]) {
    const date = shiftDate(today, k);
    for (const train of src.trains) {
      const cal = src.calendars[train.calendarId];
      const first = train.stops[0];
      if (!cal || !first || first.stationId !== station || train.stops.length < 2 || !runsOn(cal, date)) continue;
      const departsAt = serviceTimeToEpoch(date, first.departs, src.timezone);
      if (departsAt < t - (back + slack) * 60_000 || departsAt > t + ahead * 60_000) continue;
      out.push({
        train: train.number, service: train.service, direction: train.direction, serviceDate: date, departs: first.departs, departsAt,
        destination: train.stops.at(-1)!.stationId, status: "scheduled", provenance: "schedule",
      });
    }
  }
  return out.sort((a, b) => a.departsAt - b.departsAt || a.train - b.train);
}

const sameRun = (row: BoardRow) => (d: LiveDeparture) => d.train === row.train && Date.parse(d.scheduledAt) === row.departsAt;

/**
 * The board at `at`: each row gets the live service's delay, expected time and status where it has them (else it
 * is the schedule's, departed once its time has passed), then rows outside the window are dropped. A late train
 * stays on the board until it actually leaves.
 */
export function liveBoard(rows: BoardRow[], view: StationView | null, at: Date | number, back = 10, ahead = 90): BoardRow[] {
  const t = new Date(at).getTime();
  return rows
    .map((row): BoardRow => {
      const d = view?.departures.find(sameRun(row));
      if (!d || d.provenance === "schedule") return { ...row, status: row.departsAt < t ? "departed" : "scheduled" };
      const expectedAt = d.expectedAt ? Date.parse(d.expectedAt) : undefined;
      return { ...row, status: d.status, delayMinutes: d.delayMinutes, expectedAt, provenance: d.provenance };
    })
    .filter((r) => {
      const when = r.expectedAt ?? r.departsAt;
      return when >= t - back * 60_000 && r.departsAt <= t + ahead * 60_000 && (r.status !== "departed" || when >= t - back * 60_000);
    });
}

/** Minutes until a row leaves, by 511's expected time when it has one. */
/** How far back a board looks for trains that may still be running late. */
export const LATE_SLACK = 60;

export const minutesUntil = (r: Pick<BoardRow, "departsAt" | "expectedAt">, at: Date | number): number =>
  Math.round(((r.expectedAt ?? r.departsAt) - new Date(at).getTime()) / 60_000);

/** A train as the hero names it: its number and scheduled departure. */
export type HeroTrain = { train: number; departsAt: number; /** Epoch ms 511 expects it to leave. */ expectedAt?: number };

/**
 * The desk board's rows: the trains still to leave in the trip's direction, without the hero's train (it is already
 * the hero, and each departure appears once), then the first `limit`. With no hero train, the board is the first `limit`.
 */
export function deskRows(rows: BoardRow[], direction: Direction, hero: HeroTrain | null | undefined, limit = 4): BoardRow[] {
  return rows
    .filter((r) => r.direction === direction && r.status !== "departed" && !(hero && r.train === hero.train && r.departsAt === hero.departsAt))
    .slice(0, limit);
}

/**
 * Whether the board can be headed "After the <hero's train>": no listed train leaves before it, by 511's expected times where it has them. One can, when it doesn't call at the rider's stop (Millbrae to Tamien: the
 * trains that end at San Jose), or when it or the hero is running late. `leaving` is every train in the board's
 * window: a hero that isn't among them leaves after it ends (at night), and an empty board says nothing of what follows.
 */
export const allAfter = (rows: BoardRow[], hero: HeroTrain, leaving: BoardRow[]): boolean =>
  leaving.some((r) => r.train === hero.train && r.departsAt === hero.departsAt) && rows.every((r) => (r.expectedAt ?? r.departsAt) >= (hero.expectedAt ?? hero.departsAt));
