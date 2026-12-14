import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import type { SystemKey } from "../ConnectionMark/ConnectionMark";
import { Icon, KIND_ICON } from "../Icon/Icon";
import { Toggle } from "../Toggle/Toggle";
import { cx } from "../../lib/format";
import { useCarry, usePresence } from "../../lib/motion";
import s from "./SystemCard.module.css";

export type SystemCardState = "rest" | "peek" | "pinned";
export type SystemLegend = {
  /** Caltrain's Express, Limited and Local chips. */
  services?: ReactNode;
  lines?: { name: string; color: string }[];
  /** "Lines", or "Routes" for ferries. */
  linesHead?: string;
  linesNote?: string;
  /** "Trains", or "Boats" for ferries. */
  marksHead: string;
  marks: { mark: ReactNode; label: string }[];
  /** "Stations", or "Stops" for Muni Metro. */
  stopsHead?: string;
  stops?: { mark: ReactNode; label: string }[];
  /** Said beneath the marks when the system has no live data: its lines and stations still show, and no trains. */
  noLive?: string;
  /** The last line: how often the system is asked. */
  how: string;
};
export type SystemCardProps = {
  system: SystemKey;
  name: string;
  note: string;
  on: boolean;
  onSwitch(on: boolean): void;
  /** Not in this week's data: greyed, the switch disabled, the key still opens. */
  missing?: boolean;
  state: SystemCardState;
  /** A mouse pointer entered (true) or left (false) the head. Never called for touch or pen. */
  onHead(over: boolean): void;
  /** A click, Enter, Space or tap on the head. */
  onToggle(): void;
  legend: SystemLegend;
  /** A word and a button under the note, e.g. "Off screen" and "Show it". */
  action?: { note: string; label: string; onAction(): void };
  /**
   * The system's lines as the kit's Chips, one a line, in a group the page names. While the card is pinned open they
   * sit in the card under its head and switch, after the switch in the tab order, and the key leaves out its own list
   * of the same lines (it keeps `linesNote`). A peek keeps the list: nothing in a peek can be pressed.
   */
  chips?: ReactNode;
  className?: string;
};

const useIsoLayoutEffect = typeof document !== "undefined" ? useLayoutEffect : useEffect;
/** A key label longer than this takes a row of its own. */
const WIDE = 24;

/** The top and foot of what can be seen of el: its nearest clipping ancestor's box, cut to the viewport. */
function visibleBounds(el: HTMLElement): { top: number; bottom: number } {
  for (let p = el.parentElement; p; p = p.parentElement) {
    if (/(auto|scroll|hidden|clip|overlay)/.test(getComputedStyle(p).overflowY)) {
      const r = p.getBoundingClientRect();
      return { top: Math.max(r.top, 0), bottom: Math.min(r.bottom, innerHeight) };
    }
  }
  return { top: 0, bottom: innerHeight };
}

function Items({ items }: { items: { mark: ReactNode; label: string }[] }) {
  return (
    <ul className={s.row}>
      {items.map((it, i) => (
        <li key={`${i}-${it.label}`} className={it.label.length > WIDE ? s.wide : undefined}>
          <span className={s.mark} aria-hidden="true">{it.mark}</span>
          {it.label}
        </li>
      ))}
    </ul>
  );
}

function Heading({ children }: { children: ReactNode }) {
  return <h5 className={cx("ct-text-label", s.h)}>{children}</h5>;
}

/**
 * One transit system on the live map's pane, as a card that opens to its own key. The head is one button (the
 * system's kind on a tile in its colour, its name, a note on its trains, a chevron); the switch beside it is its own
 * control. Controlled: `state` comes from useSystemCards, which turns pointing and clicking into peek and pin.
 */
export function SystemCard({ system, name, note, on, onSwitch, missing = false, state, onHead, onToggle, legend, action, chips, className }: SystemCardProps) {
  const uid = useId();
  const keyId = `${uid}key`;
  // The cards below a pinned key Carry to make room: each card glides from where it was.
  const root = useCarry<HTMLDivElement>(`system-card${uid}`);
  const head = useRef<HTMLButtonElement>(null);
  const key = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState(false);
  const [up, setUp] = useState(false);
  const { present, leaving, done } = usePresence(state !== "rest");

  // Where the key sits: over the cards below (a peek) or in the list (pinned). A leaving key keeps the place it had.
  const lastPlace = useRef<"over" | "list">("over");
  const place = state === "peek" ? "over" : state === "pinned" ? "list" : lastPlace.current;
  useIsoLayoutEffect(() => {
    lastPlace.current = place;
  });

  const onHeadRef = useRef(onHead);
  useIsoLayoutEffect(() => {
    onHeadRef.current = onHead;
  });
  // Native listeners: React builds its pointerenter from pointerover, Preact listens for the real event. Only a mouse
  // can point at a head; a touch or a pen goes straight to the click. A card removed from the list under the pointer
  // never hears pointerleave, so it says the pointer has gone as it unmounts: the hook drops its rest, its peek and the
  // Escape listener with it.
  useEffect(() => {
    const el = head.current;
    if (!el) return undefined;
    let over = false;
    const enter = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      over = true;
      setHover(true);
      onHeadRef.current(true);
    };
    const leave = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      over = false;
      setHover(false);
      onHeadRef.current(false);
    };
    el.addEventListener("pointerenter", enter);
    el.addEventListener("pointerleave", leave);
    return () => {
      el.removeEventListener("pointerenter", enter);
      el.removeEventListener("pointerleave", leave);
      if (over) onHeadRef.current(false);
    };
  }, []);

  // A peek whose foot would pass the visible foot of its scroll parent opens upward, where there is more room. Measured
  // when the state changes, not on a scroll or when a card above pins: an open key never flips under the pointer.
  useIsoLayoutEffect(() => {
    if (state !== "peek" || !root.current || !key.current) return;
    const r = root.current.getBoundingClientRect();
    const height = key.current.getBoundingClientRect().height;
    const seen = visibleBounds(root.current);
    const below = seen.bottom - r.bottom;
    const next = height > below && r.top - seen.top > below;
    if (next !== up) setUp(next);
  }, [state]);

  const over = present && place === "over";
  // The chips stand for the key's list of lines only while they show: pinned open.
  const chipsShown = Boolean(chips) && state === "pinned";
  return (
    <div
      ref={root}
      className={cx(s.root, s[system], "ct-motion", className)}
      data-system-card={system}
      data-state={state}
      data-on={on ? "true" : "false"}
      data-missing={missing ? "true" : undefined}
      data-up={over && up ? "true" : undefined}
      data-key={present ? place : undefined}
      data-hover={hover ? "true" : undefined}
    >
      <div className={s.box}>
        <div className={s.head}>
          <button ref={head} type="button" className={s.open} aria-expanded={state === "pinned"} aria-controls={keyId} onClick={onToggle}>
            <span className={s.tile} aria-hidden="true"><Icon name={KIND_ICON[system]} size={20} /></span>
            <span className={s.text}>
              <span className={s.name}>{name}</span>
              <span className="ct-sr">, </span>
              <span className={s.note}>{note}</span>
            </span>
            <span className={s.chev} aria-hidden="true"><Icon name="chevron-down" size={16} /></span>
          </button>
          <span className={s.rule} aria-hidden="true" />
          <Toggle label={`${name} on the map`} hideLabel checked={on} onChange={onSwitch} disabled={missing} className={s.switch} />
        </div>
        {action ? (
          <p className={s.action}>
            <span>{action.note}</span>
            <button type="button" className={s.actionButton} onClick={action.onAction}>{action.label}</button>
          </p>
        ) : null}
        {chipsShown ? <div className={s.chips} data-chips="">{chips}</div> : null}
      </div>
      {present ? (
        <div
          ref={key}
          id={keyId}
          role="region"
          aria-label={`${name} on the map`}
          aria-hidden={state === "pinned" ? undefined : true}
          className={cx(s.key, leaving ? "ct-depart" : "ct-arrive")}
          onAnimationEnd={(e) => {
            if (leaving && e.target === e.currentTarget) done();
          }}
        >
          {legend.services ? (
            <div className={s.sec}>
              <Heading>Service</Heading>
              <div className={s.row}>{legend.services}</div>
            </div>
          ) : null}
          {legend.lines?.length && !chipsShown ? (
            <div className={s.sec}>
              <Heading>{legend.linesHead ?? "Lines"}</Heading>
              <ul className={s.lines}>
                {legend.lines.map((l, i) => (
                  <li key={`${i}-${l.name}`}>
                    <span className={s.swatch} style={{ "--ct-sc-line": l.color } as CSSProperties} aria-hidden="true" />
                    {l.name}
                  </li>
                ))}
              </ul>
              {legend.linesNote ? <p className={s.small}>{legend.linesNote}</p> : null}
            </div>
          ) : chipsShown && legend.linesNote ? (
            <p className={s.small}>{legend.linesNote}</p>
          ) : null}
          <div className={s.sec}>
            <Heading>{legend.marksHead}</Heading>
            <Items items={legend.marks} />
            {legend.noLive ? <p className={s.small}>{legend.noLive}</p> : null}
          </div>
          {legend.stops?.length ? (
            <div className={s.sec}>
              <Heading>{legend.stopsHead ?? "Stations"}</Heading>
              <Items items={legend.stops} />
            </div>
          ) : null}
          <p className={s.how}><Icon name="clock" size={16} />{legend.how}</p>
        </div>
      ) : null}
    </div>
  );
}
