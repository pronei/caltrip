// What the map draws, in @caltrip/data's terms: its stations with where they sit on the drawn line, and its
// vehicles with the service and direction a TrainChip and a sentence about the train need.
import type { Departure, Direction, Service, Station, VehiclePosition } from "@caltrip/data";
import type { RunEnd } from "../lib/train-place";

export type { Direction, Service };
export type LngLat = [number, number];

/** A station as the map draws it: @caltrip/data's facts, and its place on the line (tools/map's corridor.json). */
export interface MapStation extends Pick<Station, "id" | "name" | "zone" | "express"> {
  /** The point on the drawn line the station sits at. */
  at: LngLat;
  /** Metres along the line from San Francisco. */
  measure: number;
  /** The days it has scheduled service, from the published calendars. */
  days: "daily" | "weekdays" | "weekends";
}

/** A train on the map: where it is, and what it is. */
export interface MapVehicle extends VehiclePosition {
  service: Service;
  direction: Direction;
  /** Standing at `between[0]` with its doors open. */
  boarding: boolean;
  /** The end of its run it is at, where the island has worked it out from the timetable (lib/train-run.ts). */
  runEnd?: RunEnd | null;
}

/** A departure on the Station tier's board: a station board row with the train's direction and terminus. */
export interface MapDeparture extends Departure {
  direction: Direction;
  destination: string;
}

/** Trains drawn with the kit's three service colours: weekend and South County trains stop like locals. */
export const chipService = (s: Service): "express" | "limited" | "local" => (s === "express" || s === "limited" ? s : "local");

export const SERVICE_NAME: Record<Service, string> = {
  express: "Express",
  limited: "Limited",
  local: "Local",
  weekend: "Weekend Local",
  "south-county": "South County",
};

/** What the page renders before the island has the timetable: the scenario's moment, its trains, and a board (none without it). */
export interface MapFirstPaint {
  /** ISO 8601 with offset; null without the scenario (the island reads the clock). */
  now: string | null;
  vehicles: MapVehicle[];
  /** The page's station board, when the page names a station. */
  board?: MapDeparture[];
}
