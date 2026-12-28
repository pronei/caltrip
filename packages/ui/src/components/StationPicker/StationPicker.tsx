import { useEffect, useId, useRef, useState, type ComponentType } from "react";
import { Icon } from "../Icon/Icon";
import { cx } from "../../lib/format";
import type { OpenProps } from "./StationPickerOpen";
import s from "./StationPicker.module.css";

export type StationPickerStation = {
  id: string;
  name: string;
  /** The GTFS short name ("Mtn View", "SJ Diridon"). Typing matches it as well as the name. */
  short?: string;
  /** Fare zone, 1–6: the list's section marks. */
  zone: number;
  /** Express trains stop here: a larger ring on the line and the word. */
  express?: boolean;
  /** Set when the station has no trains in the published timetable (Stanford): it keeps its place on the line and can be read, never chosen. The text is its note, e.g. "No regular service. Palo Alto is 0.5 mi away." */
  unserved?: string;
};

/** One of the stations nearest the rider, with its distance as words ("0.4 mi"). */
export type StationPickerNear = { id: string; distance: string };

export type StationPickerProps = {
  /** The visible label above the field ("From", "To"); also the sheet's title and the popover's name. */
  label: string;
  /** The form field's name ("from", "to"): the native select submits it. */
  name: string;
  /** Every station in line order, San Francisco first. */
  stations: StationPickerStation[];
  /** The chosen station's id. */
  value: string;
  onChange: (id: string) => void;
  /** The other field: its row says that choosing it swaps the two, and the line draws the trip between them. */
  other?: { id: string; label: string };
  /** Render the native select instead of the button: before the island hydrates, and so without script. */
  native?: boolean;
  /** The rider's saved trip. Its stations sit above the line when the pair on screen isn't already it. */
  saved?: { from: string; to: string };
  /** "Near you". Called only from a tap. Resolve with the nearest stations, nearest first; reject with the sentence to show. Leave it out to hide Near you. */
  findNear?: () => Promise<StationPickerNear[]>;
  /** Where a trip between two stations changes trains ("San Jose Diridon"), or null when a train runs through. */
  changeAt?: (a: string, b: string) => string | null;
  /** The place search a name the list doesn't have is sent to, e.g. (q) => `/stations?q=${encodeURIComponent(q)}`. */
  placeHref?: (query: string) => string;
  /** The edge the desktop popover hangs from: the field's left (`start`), or its right (`end`) for a field at the end of a row. */
  align?: "start" | "end";
  className?: string;
};

/** What Near you has to say: nothing asked yet, asking, the nearest stations, or why there are none. */
export type NearState = { state: "idle" } | { state: "asking" } | { state: "found"; list: StationPickerNear[] } | { state: "failed"; why: string };

const WIDE = "(min-width: 960px)";
const FAILED = "Couldn't find where you are. Type a station instead.";

// The open list is a chunk of its own, so a page's first script carries only the field: fetched once the page is idle,
// or by the first open. If it can't be fetched, the field falls back to the native select.
let chunk: Promise<typeof import("./StationPickerOpen")> | null = null;
const load = () => (chunk ??= import("./StationPickerOpen").catch((e) => { chunk = null; throw e; }));

/** A station field: closed, a button that reads like a select; open, the line itself, in a sheet on phones and a popover from 960px. */
export function StationPicker({ label, name, stations, value, onChange, other, native = false, saved, findNear, changeAt, placeHref, align = "start", className }: StationPickerProps) {
  const uid = useId();
  const [Open, setOpen] = useState<ComponentType<OpenProps> | null>(null);
  const [broken, setBroken] = useState(false);
  const [mode, setMode] = useState<"sheet" | "popover" | null>(null);
  const [seed, setSeed] = useState("");
  const [keyed, setKeyed] = useState(false);
  const [near, setNear] = useState<NearState>({ state: "idle" });
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const current = stations.find((x) => x.id === value);
  // The name Rolls in when it changes, not when the field first appears in place of the select.
  const first = useRef(value);
  const rolled = value !== first.current;

  const fetchOpen = () => load().then(
    (m) => { setOpen(() => m.StationPickerOpen); return true; },
    () => { setBroken(true); return false; },
  );
  useEffect(() => {
    if (native) return;
    const idle = typeof requestIdleCallback === "function" ? requestIdleCallback : (f: () => void) => setTimeout(f, 200);
    idle(() => { void fetchOpen(); });
  }, [native]);

  const open = (typed = "", byKey = false) => {
    const as = typeof matchMedia === "function" && matchMedia(WIDE).matches ? "popover" : "sheet";
    void fetchOpen().then((ok) => { if (ok) { setSeed(typed); setKeyed(byKey); setMode(as); } });
  };
  // The sheet hands focus back to the field itself; the popover does it here.
  const close = (refocus = true) => {
    if (mode === "popover" && refocus) button.current?.focus();
    setMode(null);
  };

  // Focus once the surface is up: the filter on desktop, or when a letter opened it; otherwise the list, so a phone's
  // keyboard doesn't cover half the line. This runs after the Sheet's own effect, which focuses its Close button first.
  // Without scrolling: the open list has already put the field's station in view, and a browser scrolls a list taller
  // than the sheet to its own top, under the sticky filter.
  useEffect(() => {
    if (!mode) return;
    (mode === "popover" || seed ? input.current : list.current)?.focus({ preventScroll: true });
  }, [mode]);

  // A popover closes, without a change, when the rider presses outside it.
  useEffect(() => {
    if (mode !== "popover") return;
    const away = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setMode(null); };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [mode]);

  const findMe = () => {
    if (!findNear || near.state === "asking") return;
    setNear({ state: "asking" });
    findNear().then(
      (found) => setNear({ state: "found", list: found }),
      (why: unknown) => setNear({ state: "failed", why: typeof why === "string" ? why : FAILED }),
    );
  };

  if (native || broken) {
    return (
      <div className={cx(s.root, className)}>
        <label htmlFor={`${uid}c`} className={cx("ct-text-label", s.label)}>{label}</label>
        <div className={s.control}>
          <select id={`${uid}c`} name={name} className={s.select} value={value} autoFocus={broken} onChange={(e) => onChange(e.currentTarget.value)}>
            {stations.map((x) => <option key={x.id} value={x.id} disabled={!!x.unserved && x.id !== value}>{x.name}</option>)}
          </select>
        </div>
      </div>
    );
  }

  return (
    // Focusable while the popover is up, so a press on its label or (in Safari, which doesn't focus buttons) its field keeps
    // focus in here. Otherwise focus goes to the page's <main>, the blur closes the popover and the click opens it again.
    // So the popover's Escape and blur are handled here, not on the popover: focus can be on this element itself.
    <div
      ref={root}
      tabIndex={mode === "popover" ? -1 : undefined}
      className={cx(s.root, className)}
      onKeyDown={(e) => { if (mode === "popover" && e.key === "Escape" && !e.defaultPrevented) { e.preventDefault(); close(); } }}
      onBlur={(e) => { if (mode === "popover" && e.relatedTarget && !root.current?.contains(e.relatedTarget as Node)) close(false); }}
    >
      <label htmlFor={`${uid}c`} id={`${uid}l`} className={cx("ct-text-label", s.label)}>{label}</label>
      <div className={s.control}>
        <button
          ref={button}
          id={`${uid}c`}
          type="button"
          className={s.field}
          aria-haspopup="dialog"
          aria-expanded={mode !== null}
          aria-labelledby={`${uid}l ${uid}v`}
          // Enter and Space click with `detail` 0: the list then opens with its focus ring showing.
          onClick={(e) => (mode ? close() : open("", e.detail === 0))}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); open("", true); }
            else if (e.key.length === 1 && e.key !== " " && !e.metaKey && !e.ctrlKey && !e.altKey) { e.preventDefault(); open(e.key, true); }
          }}
        >
          {/* A new name Rolls in (a fade over 180ms); figures never fade, but a station name isn't one. */}
          <span key={value} id={`${uid}v`} className={cx("ct-text-heading", rolled && "ct-fade", s.value)}>{current?.name ?? value}</span>
          <Icon name="chevron-down" size={16} className={s.chev} />
        </button>
        {Open ? (
          <Open
            mode={mode} align={align} uid={uid} label={label} stations={stations} value={value} other={other} saved={saved}
            changeAt={changeAt} placeHref={placeHref} seed={seed} keyed={keyed} near={findNear ? near : null} onNear={findMe}
            input={input} list={list} onChoose={(id) => { if (id !== value) onChange(id); close(); }} onClose={close}
          />
        ) : null}
      </div>
    </div>
  );
}
