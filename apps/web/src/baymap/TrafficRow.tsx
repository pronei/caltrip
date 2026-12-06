// The traffic switch in the Bay sheet (M6), under Roads in On the map: "Slow roads, cars only", from TomTom. Off at
// first; the choice is kept on the device. While it is on, the island asks the live service for /traffic once a minute
// and draws it under every transit line (trafficLayers, loaded only then). The page never talks to TomTom.
import { Toggle } from "@caltrip/ui";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Map as MapLibreMap } from "maplibre-gl";
import type { Theme } from "./style";
import { loadOn, saveOn, startTrafficPoll, STEP_WORDS, trafficNote, type TrafficFile, type TrafficState } from "./traffic";
import s from "./BayMap.module.css";

/** The row: the four steps' swatch, the switch with where traffic comes from and how old it is, and the key while it is drawn. */
export function TrafficRow(p: { state: TrafficState; on: boolean; onChange(on: boolean): void; now: number; disabledNote?: string }) {
  const note = p.disabledNote ?? ((p.on && trafficNote(p.state, p.now)) || "From TomTom");
  return (
    <div>
      {/* A polite live region, as the note under the switch was: a change in the note (loading, its age, not available)
          is announced. The switch's own state is an attribute, which a live region doesn't announce. */}
      <div className={s.roads} aria-live="polite">
        <span className={s.heat} aria-hidden="true" />
        <Toggle label="Slow roads, cars only" description={note} checked={p.on && !p.disabledNote} onChange={p.onChange} disabled={Boolean(p.disabledNote)} />
      </div>
      {p.on && !p.disabledNote && p.state.kind === "on" ? (
        <ul className={s.trafficKey} aria-label="Traffic key">
          {([1, 2, 3, 4] as const).map((n) => (
            <li key={n}><span className={s.trafficLine} data-traffic-step={n} aria-hidden="true" />{STEP_WORDS[n]}</li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function storage(): Storage | undefined {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}

function currentTheme(): Theme {
  const forced = document.documentElement.dataset.theme;
  if (forced === "light" || forced === "dark") return forced;
  return matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

type Handle = ReturnType<typeof import("./trafficLayers").addTraffic>;

/**
 * The traffic switch's state, the poll while it is on, and the layers once the map is ready. `liveUrl` empty (no
 * live service): the switch is disabled and says why. Returns what the row and the attribution need.
 */
export function useTraffic(o: { getMap(): MapLibreMap | undefined; ready: boolean; liveUrl: string; acceptReplay: boolean }) {
  const [on, setOnState] = useState(false);
  const [state, setState] = useState<TrafficState>({ kind: "off" });
  const handle = useRef<Handle | null>(null);
  const fileRef = useRef<TrafficFile | null>(null);
  const live = Boolean(o.liveUrl);

  // Read after hydration, so the server's HTML (off) and the first client render agree.
  useEffect(() => setOnState(loadOn(storage())), []);
  const setOn = useCallback((v: boolean) => {
    setOnState(v);
    saveOn(storage(), v);
  }, []);

  useEffect(() => {
    if (!on || !live) {
      setState({ kind: "off" });
      return;
    }
    setState({ kind: "loading" });
    return startTrafficPoll({ url: `${o.liveUrl}/traffic`, fetch: (u) => fetch(u), onState: setState, acceptReplay: o.acceptReplay });
  }, [on, live, o.liveUrl, o.acceptReplay]);

  fileRef.current = state.kind === "on" ? state.file : null;
  useEffect(() => handle.current?.set(fileRef.current), [state]);

  // The layers: loaded the first time traffic is on with the map ready; removed when it is switched off.
  const { getMap, ready } = o;
  useEffect(() => {
    if (!ready || !on || !live) return;
    let cancelled = false;
    import("./trafficLayers").then(
      ({ addTraffic }) => {
        const map = getMap();
        if (cancelled || !map) return;
        handle.current = addTraffic(map, currentTheme());
        handle.current.set(fileRef.current);
      },
      () => setState({ kind: "unavailable" }),
    );
    const onTheme = () => handle.current?.setTheme(currentTheme());
    const themeAttr = new MutationObserver(onTheme);
    themeAttr.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    const dark = matchMedia("(prefers-color-scheme: dark)");
    dark.addEventListener("change", onTheme);
    return () => {
      cancelled = true;
      themeAttr.disconnect();
      dark.removeEventListener("change", onTheme);
      handle.current?.remove();
      handle.current = null;
    };
  }, [ready, on, live, getMap]);

  return {
    on: on && live,
    setOn,
    state,
    disabledNote: live ? undefined : "Traffic needs the live service",
    /** TomTom's credit, beside OpenStreetMap's, while its traffic is drawn. */
    attribution: state.kind === "on" && state.file.source === "tomtom" ? state.file.attribution : null,
  };
}
