/**
 * @caltrip/data: types, schedule queries and real-time merging. Isomorphic and
 * light; the GTFS JSON lives behind "@caltrip/data/caltrain", the 511 client
 * behind "@caltrip/data/live", the scenario behind "@caltrip/data/fixtures".
 */
export * from "./types.ts";
export * from "./time.ts";
export { createSchedule, type Schedule, type DeparturesOptions } from "./gtfs/query.ts";
export { firstDeparture, lastDeparture, nextTrips, runsOn, shiftDate, tripsOn, type PairSource, type PairTrip } from "./gtfs/pair.ts";
export { originFile, pairSource, type OriginFile } from "./gtfs/origin.ts";
export { mergeDepartures, stopState, type ScheduledDeparture, type StopState } from "./live/merge.ts";
export * from "./places/index.ts";
export * from "./network/index.ts";
