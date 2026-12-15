import { useId, type ReactNode } from "react";
import type { SystemKey } from "../ConnectionMark/ConnectionMark";
import { Icon, KIND_ICON } from "../Icon/Icon";
import { Toggle } from "../Toggle/Toggle";
import { cx } from "../../lib/format";
import { useCarry, usePresence } from "../../lib/motion";
import s from "./SystemCard.module.css";

/** Closed, or opened by a press on its head. Nothing opens a card by pointing at it (the owner's review, 2026-12-15). */
export type SystemCardState = "rest" | "open";
export type SystemCardProps = {
  system: SystemKey;
  name: string;
  note: string;
  on: boolean;
  onSwitch(on: boolean): void;
  /** Not in this week's data: greyed, the switch disabled. */
  missing?: boolean;
  /** Only with `chips`: a card with nothing to open has no state. */
  state?: SystemCardState;
  /** A click, Enter, Space or tap on the head: the only way a card opens or closes. Only with `chips`. */
  onToggle?(): void;
  /** A word and a button under the note, e.g. "Off screen" and "Show it". */
  action?: { note: string; label: string; onAction(): void };
  /**
   * The system's lines as the kit's Chips, one a line, in a group the page names: all an opened card holds. Without
   * them the head is plain words, not a button, and the card never opens (Caltrain, with one line, has none).
   */
  chips?: ReactNode;
  className?: string;
};

/**
 * One transit system on the live map's pane, as a card with a switch to show or hide it, that opens to its lines'
 * chips. The head (the system's kind on a tile in its colour, its name, a note on its trains, a chevron) is one button
 * when there are chips; the switch beside it is its own control. Controlled: `state` comes from useSystemCards, which
 * opens and closes a card when its head is pressed. The marks' key is the page's, outside the cards.
 */
export function SystemCard({ system, name, note, on, onSwitch, missing = false, state = "rest", onToggle, action, chips, className }: SystemCardProps) {
  const uid = useId();
  const chipsId = `${uid}chips`;
  // The cards below an opened card Carry to make room: each card glides from where it was.
  const root = useCarry<HTMLDivElement>(`system-card${uid}`);
  const opens = Boolean(chips);
  const open = opens && state === "open";
  const { present, leaving, done } = usePresence(open);
  const words = (
    <>
      <span className={s.tile} aria-hidden="true"><Icon name={KIND_ICON[system]} size={20} /></span>
      <span className={s.text}>
        <span className={s.name}>{name}</span>
        <span className="ct-sr">, </span>
        <span className={s.note}>{note}</span>
      </span>
    </>
  );
  return (
    <div
      ref={root}
      className={cx(s.root, s[system], "ct-motion", className)}
      data-system-card={system}
      data-state={opens ? state : undefined}
      data-on={on ? "true" : "false"}
      data-missing={missing ? "true" : undefined}
    >
      <div className={s.box}>
        <div className={s.head}>
          {opens ? (
            <button type="button" className={s.open} data-head="" aria-expanded={open} aria-controls={chipsId} onClick={onToggle}>
              {words}
              <span className={s.chev} aria-hidden="true"><Icon name="chevron-down" size={16} /></span>
            </button>
          ) : (
            <span className={cx(s.open, s.still)} data-head="">{words}</span>
          )}
          <span className={s.rule} aria-hidden="true" />
          <Toggle label={`${name} on the map`} hideLabel checked={on} onChange={onSwitch} disabled={missing} className={s.switch} />
        </div>
        {action ? (
          <p className={s.action}>
            <span>{action.note}</span>
            <button type="button" className={s.actionButton} onClick={action.onAction}>{action.label}</button>
          </p>
        ) : null}
      </div>
      {opens ? (
        <div
          id={chipsId}
          className={cx(s.chips, present ? (leaving ? "ct-depart" : "ct-arrive") : undefined)}
          data-chips={present ? "" : undefined}
          aria-hidden={leaving || undefined}
          hidden={!present}
          onAnimationEnd={(e) => {
            if (leaving && e.target === e.currentTarget) done();
          }}
        >
          {present ? chips : null}
        </div>
      ) : null}
    </div>
  );
}
