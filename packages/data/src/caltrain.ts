/**
 * The Caltrain schedule from `generated/caltrain.json`, ready to query.
 * Server and build-time only: importing this pulls ~350 KB of JSON, so islands
 * get their data as props instead.
 */
import json from "../generated/caltrain.json" with { type: "json" };
import { createSchedule } from "./gtfs/query.ts";
import type { ScheduleData } from "./types.ts";

export const caltrainData = json as unknown as ScheduleData;
export const caltrain = createSchedule(caltrainData);
