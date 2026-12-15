import { useId, type CSSProperties, type ReactNode } from "react";
import type { SystemKey } from "../ConnectionMark/ConnectionMark";
import { Icon, KIND_ICON } from "../Icon/Icon";
import { Toggle } from "../Toggle/Toggle";
import { cx } from "../../lib/format";
import { useCarry, usePresence } from "../../lib/motion";
import s from "./SystemCard.module.css";

/** Closed, or opened by a press on its head. Nothing opens a card by pointing at it (the owner's review, 2026-12-15). */
export type SystemCardState = "rest" | "open";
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
  /** A click, Enter, Space or tap on the head: the only way a card opens or closes. */
  onToggle(): void;
  legend: SystemLegend;
  /** A word and a button under the note, e.g. "Off screen" and "Show it". */
  action?: { note: string; label: string; onAction(): void };
  /**
   * The system's lines as the kit's Chips, one a line, in a group the page names. While the card is open they sit in
   * the card under its head and switch, after the switch in the tab order, and the key leaves out its own list of the
   * same lines (it keeps `linesNote`).
   */
  chips?: ReactNode;
  className?: string;
};

/** A key label longer than this takes a row of its own. */
const WIDE = 24;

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
 * control. Controlled: `state` comes from useSystemCards, which opens and closes a card when its head is pressed.
 */
export function SystemCard({ system, name, note, on, onSwitch, missing = false, state, onToggle, legend, action, chips, className }: SystemCardProps) {
  const uid = useId();
  const keyId = `${uid}key`;
  // The cards below an opened key Carry to make room: each card glides from where it was.
  const root = useCarry<HTMLDivElement>(`system-card${uid}`);
  const { present, leaving, done } = usePresence(state === "open");

  // The chips stand for the key's list of lines only while they show: open.
  const chipsShown = Boolean(chips) && state === "open";
  return (
    <div
      ref={root}
      className={cx(s.root, s[system], "ct-motion", className)}
      data-system-card={system}
      data-state={state}
      data-on={on ? "true" : "false"}
      data-missing={missing ? "true" : undefined}
    >
      <div className={s.box}>
        <div className={s.head}>
          <button type="button" className={s.open} aria-expanded={state === "open"} aria-controls={keyId} onClick={onToggle}>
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
          id={keyId}
          role="region"
          aria-label={`${name} on the map`}
          aria-hidden={leaving || undefined}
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
