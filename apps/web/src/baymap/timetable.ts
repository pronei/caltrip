// The timetable slice (/map/timetable.json), fetched once per page however many parts of the map ask for it.
import { createSchedule, type RealtimeSnapshot, type Schedule } from "@caltrip/data";
import { useEffect, useState } from "react";
import type { TimetablePayload } from "../map/timetable";

export type Timetable = { payload: TimetablePayload; schedule: Schedule; realtime: RealtimeSnapshot };

const loads = new Map<string, Promise<Timetable>>();

export function loadTimetable(url: string): Promise<Timetable> {
  let p = loads.get(url);
  if (!p) {
    p = fetch(url)
      .then((res) => (res.ok ? (res.json() as Promise<TimetablePayload>) : Promise.reject(new Error(`${url}: HTTP ${res.status}`))))
      .then((payload) => ({ payload, schedule: createSchedule(payload.data), realtime: payload.realtime }));
    // A failed load can be tried again by the next caller.
    p.catch(() => loads.delete(url));
    loads.set(url, p);
  }
  return p;
}

/**
 * The timetable once it has loaded (null until then, and on the server), and whether its load failed, so a part
 * waiting for it can say that rather than that it is loading for ever (#240).
 */
export function useTimetable(url: string): { timetable: Timetable | null; failed: boolean } {
  const [t, setT] = useState<Timetable | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let cancelled = false;
    setFailed(false);
    loadTimetable(url).then(
      (v) => !cancelled && setT(v),
      (err) => {
        console.warn("The map's timetable could not load:", err);
        if (!cancelled) setFailed(true);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [url]);
  return { timetable: t, failed };
}
