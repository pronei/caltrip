// Where trains are, estimated from the published timetable and replayed from the scenario's 5:57 PM: the stand-in
// for the vehicle feed until services/live streams 511 positions. At 5:57 it reproduces docs/data.md's eleven trains
// (152 just out of San Francisco, 150 at Hillsdale, 153 boarding at Diridon, …); after that, trains keep to the
// timetable, so new ones leave and others finish. The positions are estimates, so they are labelled illustrative.
import { measureLine, pointAt } from "../geo";
import { corridor, schedule, stations } from "./index";
import { DELAYS, SCENARIO_NOW, SCENARIO_SECONDS } from "./scenario";
import type { ScheduledTrip, VehiclePosition } from "./types";

/** Seconds a train stands at a station before its timetabled departure (the timetable gives one time per stop). */
const DWELL = 60;
/** Seconds a train stands at its first station before leaving, and at its last after arriving. */
const AT_ORIGIN = 120;
const AT_TERMINAL = 60;
/** How often the replay sends positions, like a feed polled every 15 s. */
export const UPDATE_SECONDS = 15;

export const line = measureLine(corridor.line);

interface Call {
  station: number;
  arrives: number;
  departs: number;
}

function calls(trip: ScheduledTrip): Call[] {
  const delay = (DELAYS[trip.train] ?? 0) * 60;
  const last = trip.stops.length - 1;
  return trip.stops.map((s, i) => {
    const departs = s[s.length - 1] * 60 + delay;
    const arrives = s[1] * 60 + delay; // [station, departs] or [station, arrives, departs]
    if (i === 0) return { station: s[0], arrives: departs - AT_ORIGIN, departs };
    if (i === last) return { station: s[0], arrives, departs: arrives + AT_TERMINAL };
    return { station: s[0], arrives: arrives < departs ? arrives : departs - DWELL, departs };
  });
}

const trips = schedule.trips.map((trip) => ({ trip, calls: calls(trip) }));

/** ISO time for a service-day second on the scenario's date. */
export function isoAt(t: number): string {
  const base = Date.parse(SCENARIO_NOW) - SCENARIO_SECONDS * 1000;
  return new Date(base + t * 1000).toISOString();
}

/** Every train on the line at `t` seconds after midnight of the scenario's service day. */
export function positionsAt(t: number): VehiclePosition[] {
  const out: VehiclePosition[] = [];
  const asOf = isoAt(t);
  for (const { trip, calls: c } of trips) {
    if (t < c[0].arrives || t > c[c.length - 1].departs) continue;
    for (let i = 0; i < c.length; i++) {
      const here = c[i], next = c[i + 1];
      let from = here, to = next ?? here, fraction = 0, boarding = false;
      if (t >= here.arrives && t <= here.departs) {
        boarding = Boolean(next); // standing at a station; at the last one, everyone gets off
        if (!next) (from = c[i - 1]), (to = here), (fraction = 1);
      } else if (next && t > here.departs && t < next.arrives) {
        fraction = (t - here.departs) / (next.arrives - here.departs);
      } else continue;
      const a = stations[from.station], b = stations[to.station];
      const { at, heading } = pointAt(line, a.measure + (b.measure - a.measure) * fraction);
      out.push({
        train: trip.train,
        service: trip.service,
        direction: trip.direction,
        lon: at[0],
        lat: at[1],
        bearing: trip.direction === "sb" ? heading : (heading + 180) % 360,
        between: [a.id, b.id],
        fraction,
        boarding,
        asOf,
        provenance: "illustrative",
      });
      break;
    }
  }
  return out.sort((a, b) => measureOf(a) - measureOf(b));
}

/** Metres from San Francisco along the line. */
export function measureOf(p: Pick<VehiclePosition, "between" | "fraction">): number {
  const a = stationMeasure.get(p.between[0]) ?? 0, b = stationMeasure.get(p.between[1]) ?? a;
  return a + (b - a) * p.fraction;
}
const stationMeasure = new Map(stations.map((s) => [s.id, s.measure]));

/** The timetable's calls for a train on the scenario day, with the illustrative delay applied. */
export function callsOf(train: string): Call[] | undefined {
  return trips.find((x) => x.trip.train === train)?.calls;
}

export interface Feed {
  /** Service-day seconds now. */
  now(): number;
  /** Calls back immediately, then on every update; returns the unsubscribe. */
  subscribe(cb: (positions: VehiclePosition[], t: number) => void): () => void;
}

/** The replay as a feed: the clock starts at 5:57:00 PM when the page opens and runs in real time. */
export function replayFeed(start = SCENARIO_SECONDS, everySeconds = UPDATE_SECONDS): Feed {
  const t0 = performance.now();
  const now = () => start + (performance.now() - t0) / 1000;
  return {
    now,
    subscribe(cb) {
      let timer: ReturnType<typeof setTimeout>;
      const tick = () => {
        const t = now();
        cb(positionsAt(t), t);
        // Next update on the replay's 15 s grid, so updates stay evenly spaced whatever the timer drift.
        const next = start + Math.ceil((t - start + 0.001) / everySeconds) * everySeconds;
        timer = setTimeout(tick, Math.max(50, (next - now()) * 1000));
      };
      tick();
      return () => clearTimeout(timer);
    },
  };
}
