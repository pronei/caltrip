import type { NetworkView } from "@caltrip/data/live/browser";
import type { SystemId } from "@caltrip/data/network";
import { cardNote } from "../baymap/cardWords";
import { heardFrom, nowOffsetMs, tooOld, useLive, useNow } from "../lib/live";
import { SCENARIO } from "../lib/mode";
import s from "./SystemLiveIsland.module.css";

/**
 * How many of a system's trains are running and how that is known, in the words of its card on the map
 * (baymap/cardWords.ts), without the card's "On ·": there is no switch here. As on the map, neither this device's old
 * copy nor a view far behind the clock is said as now. The server draws the same line, so an answer changes only words.
 */
export default function SystemLiveIsland({ system }: { system: SystemId }) {
  const live = useLive<NetworkView>(SCENARIO ? null : "network");
  useNow(live); // re-rendered on the clock, so a view that ages in an open tab is set aside
  const now = live?.view ? Date.now() + nowOffsetMs(live) : null;
  const view = live?.view && !live.cached && !tooOld(live, now) ? live.view : null;
  // A lost connection leaves the last view standing. The map's header says so; here the line itself does.
  const row = view?.systems.find((x) => x.system === system);
  const status = row && live?.status !== "live" ? { ...row, stale: true } : row;
  const said = cardNote(system, {
    on: true, missing: false, status, replay: live?.source === "replay", heard: heardFrom(live, { now }),
  }).replace(/^On · /, "");
  return <p className={`ct-text-small ${s.line}`} data-system-live="">{said[0].toUpperCase() + said.slice(1)}</p>;
}
