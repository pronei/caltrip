import { useEffect, useMemo, useState, type CSSProperties, type KeyboardEvent, type RefObject } from "react";
import { Icon } from "../Icon/Icon";
import { Sheet } from "../Sheet/Sheet";
import { cx } from "../../lib/format";
import { brake, TRAVEL, usePresence } from "../../lib/motion";
import type { NearState, StationPickerStation } from "./StationPicker";
import s from "./StationPickerOpen.module.css";

export type OpenProps = {
  mode: "sheet" | "popover" | null;
  align: "start" | "end";
  uid: string;
  label: string;
  stations: StationPickerStation[];
  value: string;
  other?: { id: string; label: string };
  saved?: { from: string; to: string };
  changeAt?: (a: string, b: string) => string | null;
  placeHref?: (query: string) => string;
  seed: string;
  /** Opened from the keyboard: the active row shows its focus ring from the start (a tap shows it only once keys are used). */
  keyed: boolean;
  near: NearState | null;
  onNear: () => void;
  root: RefObject<HTMLDivElement | null>;
  input: RefObject<HTMLInputElement | null>;
  list: RefObject<HTMLUListElement | null>;
  onChoose: (id: string) => void;
  onClose: (refocus?: boolean) => void;
};

type Seg = { kind: "none" | "solid" | "dot"; trip: boolean };
type Row = { key: string; st: StationPickerStation; top: Seg; bottom: Seg; change: string | null; note: boolean; distance: string };
type Group = { key: string; label: string; zone: number; seg: Seg; rows: Row[] };

/** Lower case, accents and apostrophes gone, every run of anything else a single space (as place search folds). */
const fold = (x: string) => x.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/['’`]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
/** A name matches when the query starts one of its words. */
const starts = (text: string | undefined, q: string) => !!text && (" " + fold(text)).includes(" " + q);
const NONE: Seg = { kind: "none", trip: false };

/** The open picker, a chunk of its own: the list in the kit's Sheet below 960px, or in a popover under the field from 960px. */
export function StationPickerOpen(props: OpenProps) {
  const { mode, align, uid, label, root, onClose } = props;
  const pop = usePresence(mode === "popover");
  return (
    <>
      {pop.present ? (
        <div
          role="dialog"
          aria-labelledby={`${uid}l`}
          className={cx(s.popover, align === "end" ? s.end : s.start, pop.leaving ? "ct-depart" : "ct-arrive")}
          style={{ "--ct-ms": `${brake(TRAVEL[1])}ms` } as CSSProperties}
          onAnimationEnd={(e) => { if (pop.leaving && e.target === e.currentTarget) pop.done(); }}
          onBlur={(e) => { if (e.relatedTarget && !root.current?.contains(e.relatedTarget as Node)) onClose(false); }}
        >
          <Panel {...props} inSheet={false} />
        </div>
      ) : null}
      {/* The Sheet renders its children only while it is up, so the list stays in it while it Departs. */}
      <Sheet open={mode === "sheet"} onClose={() => onClose()} height="full" title={label}>
        <Panel {...props} inSheet />
      </Sheet>
    </>
  );
}

/** The open list: the filter, Near you, the shortcuts and the line, zone by zone. */
function Panel({ uid, label, stations, value, other, saved, changeAt, placeHref, seed, keyed, near, onNear, input, list, onChoose, onClose, inSheet }: OpenProps & { inSheet: boolean }) {
  const [query, setQuery] = useState(seed);
  const [active, setActive] = useState("");
  // The ring on the active row is for keyboards (and for the first match while typing); screen readers follow aria-activedescendant either way.
  const [keyboard, setKeyboard] = useState(keyed);
  const q = fold(query);
  const { groups, keys, zoneOf, count } = useMemo(
    () => build(stations, value, other, saved, near, changeAt, q),
    [stations, value, other, saved, near, changeAt, q],
  );
  const domId = (key: string) => `${uid}-${key}`;
  const idOf = (key: string) => key.slice(key.indexOf(":") + 1);
  const unserved = (key: string) => !!stations.find((x) => x.id === idOf(key))?.unserved;
  // Nothing moved yet: the field's own station on the line, or the first match while the rider types.
  const fallback = q ? keys.find((k) => !unserved(k)) ?? "" : `line:${value}`;
  const current = keys.includes(active) ? active : keys.includes(fallback) ? fallback : "";

  // Open on the field's own station, in the middle of the view, or with the list at its top when the station is near it.
  useEffect(() => {
    document.getElementById(domId(`line:${value}`))?.scrollIntoView?.({ block: "center" });
  }, []);
  useEffect(() => {
    if (active) document.getElementById(domId(active))?.scrollIntoView?.({ block: "nearest" });
  }, [active]);
  // When Near you answers, its first station takes the focus ring.
  useEffect(() => {
    if (near?.state !== "found" || !near.list.length) return;
    setActive(`near:${near.list[0]!.id}`);
    (inSheet ? list.current : input.current)?.focus({ preventScroll: true });
  }, [near?.state]);

  const pick = (key: string) => { if (!unserved(key)) onChoose(idOf(key)); };
  const type = (v: string) => { setQuery(v); setActive(""); };

  const onKey = (e: KeyboardEvent<HTMLElement>) => {
    const inField = e.currentTarget === input.current;
    const at = keys.indexOf(current);
    let next = -1;
    switch (e.key) {
      case "ArrowDown": next = at < 0 ? 0 : Math.min(keys.length - 1, at + 1); break;
      case "ArrowUp": next = at < 0 ? 0 : Math.max(0, at - 1); break;
      case "Home": case "End":
        if (inField && query) return; // the caret's, while there is text to move through
        next = e.key === "Home" ? 0 : keys.length - 1;
        break;
      case "PageDown": case "PageUp": {
        // A zone at a time: the first station of the next (or previous) zone on the line.
        const z = zoneOf[current] ?? 0;
        const zones = [...new Set(keys.map((k) => zoneOf[k]).filter((x): x is number => !!x))];
        const target = e.key === "PageDown" ? zones.find((x) => x > z) : [...zones].reverse().find((x) => x < z) ?? zones[0];
        next = target === undefined ? keys.length - 1 : keys.findIndex((k) => zoneOf[k] === target);
        break;
      }
      case "Enter": e.preventDefault(); if (current) pick(current); return;
      case "Escape": e.preventDefault(); onClose(); return;
      default:
        // Typing on the list moves to the filter and keeps the letter.
        if (!inField && e.key.length === 1 && !e.metaKey && !e.ctrlKey && !e.altKey) {
          e.preventDefault();
          type(query + e.key);
          input.current?.focus();
        }
        return;
    }
    if (!keys.length) return;
    e.preventDefault();
    setKeyboard(true);
    setActive(keys[Math.max(0, next)]!);
  };
  const ring = keyboard || !!q;

  const otherName = other ? stations.find((x) => x.id === other.id)?.name ?? "" : "";
  const said = q ? (count ? `${count} ${count === 1 ? "station" : "stations"}` : "No station matches")
    : near?.state === "asking" ? "Finding you…"
    : near?.state === "found" ? `${near.list.length} ${near.list.length === 1 ? "station" : "stations"} near you`
    : near?.state === "failed" ? near.why
    : "";

  return (
    <div className={cx(s.panel, inSheet && s.inSheet)}>
      <div className={s.filter}>
        <div className={s.search}>
          <label htmlFor={`${uid}q`} className="ct-sr">Find a station</label>
          <span className={s.searchIcon}><Icon name="search" size={20} /></span>
          <input
            ref={input}
            id={`${uid}q`}
            className={s.input}
            type="text"
            role="combobox"
            // It claims the list only while there is one: with no match there is nothing to control.
            aria-expanded={groups.length > 0}
            aria-controls={groups.length ? `${uid}lb` : undefined}
            aria-autocomplete="list"
            aria-activedescendant={current ? domId(current) : undefined}
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="go"
            placeholder="Station name"
            value={query}
            onChange={(e) => type(e.currentTarget.value)}
            onKeyDown={onKey}
          />
          {query ? (
            <button type="button" className={s.clear} aria-label="Clear" onClick={() => { type(""); input.current?.focus(); }}>
              <Icon name="close" size={20} />
            </button>
          ) : null}
        </div>
      </div>

      {near && !q && near.state !== "found" ? (
        <div>
          <p className={cx("ct-text-label", s.ghead)}>Near you</p>
          {near.state === "failed" ? <p className={s.failed}>{near.why}</p> : (
            <button type="button" className={s.locate} aria-disabled={near.state === "asking"} onClick={onNear}>
              <span className={s.ico}><Icon name="pin" size={20} /></span>
              {near.state === "asking" ? "Finding you…" : "Use my location"}
            </button>
          )}
        </div>
      ) : null}

      {groups.length ? (
        <ul
          ref={list}
          id={`${uid}lb`}
          className={s.list}
          role="listbox"
          aria-label={`${label} stations`}
          tabIndex={inSheet ? 0 : -1}
          aria-activedescendant={current ? domId(current) : undefined}
          onKeyDown={onKey}
        >
          {groups.map((g) => (
            <li key={g.key} role="presentation">
              <ul role="group" className={s.group} aria-labelledby={`${uid}-g-${g.key}`}>
                {g.zone ? (
                  <li role="presentation" id={`${uid}-g-${g.key}`} className={s.zone}>
                    <span className={s.rail} aria-hidden="true"><Line seg={g.seg} cls={s.seg} /></span>
                    <span className="ct-text-label">Zone</span>{" "}<span className={s.zoneN}>{g.zone}</span>
                  </li>
                ) : (
                  <li role="presentation" id={`${uid}-g-${g.key}`} className={cx("ct-text-label", s.ghead)}>{g.label}</li>
                )}
                {g.rows.flatMap((r) => {
                  const isThis = r.st.id === value, isOther = r.st.id === other?.id, off = !!r.st.unserved;
                  const hit = q && !isOther ? highlight(r.st.name, query) : null;
                  const row = (
                    <li
                      key={r.key}
                      id={domId(r.key)}
                      role="option"
                      aria-selected={isThis}
                      aria-disabled={off || undefined}
                      className={cx(s.row, isThis && s.selected, isOther && s.other, off && s.off, ring && current === r.key && s.active)}
                      onClick={() => pick(r.key)}
                    >
                      <span className={s.rail} aria-hidden="true">
                        <Line seg={r.top} cls={s.top} />
                        <Line seg={r.bottom} cls={s.bottom} />
                        <span className={cx(s.mark, isThis ? s.markThis : isOther ? s.markOther : off ? s.markOff : r.st.express && s.markExpress)} />
                      </span>
                      <span className={s.text}>
                        <span className={s.name}>{hit ? <>{hit[0]}<span className={s.hit}>{hit[1]}</span>{hit[2]}</> : r.st.name}</span>
                        {isOther && other ? <span className={s.sub}>Your {other.label} station. Choosing it swaps the two.</span>
                          : off ? <span className={s.sub}>{r.st.unserved}</span> : null}
                      </span>
                      <span className={s.meta}>
                        {r.st.express ? <span className={s.word}>Express</span> : null}
                        {r.change ? <span className={s.word}>1 change<span className="ct-sr"> at {r.change}</span></span> : null}
                        {r.distance ? <span className={s.dist}>{r.distance}</span> : null}
                        {isOther ? <Icon name="arrow-swap" size={16} /> : null}
                        {isThis ? <Icon name="check" size={20} className={s.check} /> : null}
                      </span>
                    </li>
                  );
                  return r.note ? [
                    <li key={`${r.key}-note`} role="presentation" className={s.note}>
                      <span className={s.rail} aria-hidden="true"><Line seg={r.top} cls={s.seg} /></span>
                      <span className={s.noteText}>{other?.label} {otherName}, these need a change at {r.change}.</span>
                    </li>,
                    row,
                  ] : [row];
                })}
              </ul>
            </li>
          ))}
        </ul>
      ) : null}

      {q && !count ? (
        <div className={s.empty}>
          <p className={s.emptyTitle}>No station called “{query.trim()}”</p>
          {placeHref ? (
            <>
              <p className={s.emptyBody}>Stations can find the station nearest a place, a ZIP code or an airport.</p>
              <a className={s.emptyLink} href={placeHref(query.trim())}>Search places for “{query.trim()}”<Icon name="chevron-right" size={16} /></a>
            </>
          ) : null}
        </div>
      ) : null}

      <p className="ct-sr" role="status">{said}</p>
    </div>
  );
}

/** One stretch of the rail: solid, dotted where the filter skipped stations, thick where it is the rider's trip. */
function Line({ seg, cls }: { seg: Seg; cls: string | undefined }) {
  if (seg.kind === "none") return null;
  return <span className={cx(cls, seg.kind === "dot" && s.dot, seg.trip && s.trip)} />;
}

/** The name split around the first word that starts with what was typed: [before, typed, after]. */
function highlight(name: string, typed: string): [string, string, string] | null {
  const t = typed.trim().toLowerCase();
  if (!t) return null;
  const lower = name.toLowerCase();
  let at = lower.indexOf(t);
  while (at > 0 && lower[at - 1] !== " ") at = lower.indexOf(t, at + 1);
  return at < 0 ? null : [name.slice(0, at), name.slice(at, at + t.length), name.slice(at + t.length)];
}

/** The rows, grouped: Saved trip, Near you, then the line zone by zone, with the keys in the order arrows move through them. */
function build(
  stations: StationPickerStation[],
  value: string,
  other: { id: string; label: string } | undefined,
  saved: { from: string; to: string } | undefined,
  near: NearState | null,
  changeAt: ((a: string, b: string) => string | null) | undefined,
  q: string,
): { groups: Group[]; keys: string[]; zoneOf: Record<string, number>; count: number } {
  const index = new Map(stations.map((x, i) => [x.id, i]));
  const a = index.get(value), b = other ? index.get(other.id) : undefined;
  const trip = a !== undefined && b !== undefined && a !== b;
  const lo = trip ? Math.min(a!, b!) : -1, hi = trip ? Math.max(a!, b!) : -1;
  const changes = (st: StationPickerStation) => (other && changeAt && !st.unserved && st.id !== other.id ? changeAt(st.id, other.id) : null);
  const row = (i: number, group: string, top: Seg = NONE, bottom: Seg = NONE, distance = ""): Row =>
    ({ key: `${group}:${stations[i]!.id}`, st: stations[i]!, top, bottom, change: changes(stations[i]!), note: false, distance });

  const groups: Group[] = [];
  if (!q && saved && other) {
    const same = (saved.from === value && saved.to === other.id) || (saved.from === other.id && saved.to === value);
    const rows = same ? [] : [saved.from, saved.to].filter((id) => id !== value && index.has(id)).map((id) => row(index.get(id)!, "saved"));
    if (rows.length) groups.push({ key: "saved", label: "Saved trip", zone: 0, seg: NONE, rows });
  }
  if (!q && near?.state === "found" && near.list.length) {
    const rows = near.list.filter((n) => index.has(n.id)).map((n) => row(index.get(n.id)!, "near", NONE, NONE, n.distance));
    groups.push({ key: "near", label: "Near you", zone: 0, seg: NONE, rows });
  }

  const shown = stations.flatMap((st, i) => (!q || starts(st.name, q) || starts(st.short, q) ? [i] : []));
  // A stretch of the rail between two stations: dotted when the filter skipped any, thick when it is the rider's trip.
  const stretch = (from: number, to: number, skipped: boolean): Seg => ({ kind: skipped ? "dot" : "solid", trip: trip && from >= lo && to <= hi });
  const last = stations.length - 1;
  let noted = false;
  for (const z of [...new Set(shown.map((i) => stations[i]!.zone))]) {
    const rows = shown.flatMap((i, n) => {
      if (stations[i]!.zone !== z) return [];
      const prev = shown[n - 1], next = shown[n + 1];
      // Past the first or last match, the line runs on through stations the filter left out.
      const top = prev !== undefined ? stretch(prev, i, i - prev > 1) : i > 0 ? stretch(i - 1, i, true) : NONE;
      const bottom = next !== undefined ? stretch(i, next, next - i > 1) : i < last ? stretch(i, i + 1, true) : NONE;
      const r = row(i, "line", top, bottom);
      // The run of stations that needs a change gets one note, where it starts.
      if (r.change && !noted) { noted = true; r.note = true; }
      return [r];
    });
    groups.push({ key: `z${z}`, label: "", zone: z, seg: rows[0]!.top, rows });
  }

  const keys = groups.flatMap((g) => g.rows.map((r) => r.key));
  const zoneOf: Record<string, number> = {};
  for (const g of groups) for (const r of g.rows) if (g.zone) zoneOf[r.key] = g.zone;
  return { groups, keys, zoneOf, count: q ? shown.length : stations.length };
}
