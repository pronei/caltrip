import type { CSSProperties } from "react";
import type { SystemKey } from "../ConnectionMark/ConnectionMark";
import { Toggle } from "../Toggle/Toggle";
import { cx } from "../../lib/format";
import s from "./SystemRow.module.css";

export type SystemRowProps = {
  system: SystemKey;
  /** In words: "BART", "VTA light rail". The switch's accessible name. */
  name: string;
  on: boolean;
  onChange: (on: boolean) => void;
  /** The second line: "38 trains · estimated from BART's stop times", "No live data right now". */
  note?: string;
  /** The network has no lines for it this week: it can't be switched on. */
  disabled?: boolean;
  /** While this is the only system on: its lines, each with its own colour, listed as a key under the row. */
  lines?: { name: string; color: string }[];
  /** `chip`: the compact pressed-or-not button for the phone's row over the map. */
  variant?: "row" | "chip";
  className?: string;
};

function Swatch({ system }: { system: SystemKey }) {
  return <span className={cx(s.swatch, s[system])} data-swatch="" data-dashed={system === "ferry" ? "" : undefined} aria-hidden="true" />;
}

/**
 * One transit system in the map's sheet: a swatch in its colour (dashed for ferries), its name, a note on its trains,
 * and a real switch. As a chip it is one pressed-or-not button; off, its name is struck through as well as unfilled.
 */
export function SystemRow({ system, name, on, onChange, note, disabled = false, lines, variant = "row", className }: SystemRowProps) {
  if (variant === "chip") {
    return (
      <button
        type="button"
        aria-pressed={on}
        disabled={disabled}
        className={cx(s.chip, on && s.chipOn, "ct-motion", className)}
        onClick={() => onChange(!on)}
      >
        <Swatch system={system} />
        <span className={s.chipName}>{name}</span>
      </button>
    );
  }
  return (
    <div className={cx(s.row, className)}>
      <div className={s.head}>
        <Swatch system={system} />
        <Toggle label={name} description={note} checked={on} onChange={onChange} disabled={disabled} className={s.toggle} />
      </div>
      {lines?.length ? (
        <ul className={s.lines} aria-label={`${name} lines`}>
          {lines.map((l) => (
            <li key={l.name} className={s.line}>
              <span className={s.lineSwatch} data-swatch="" style={{ "--ct-sr-line": l.color } as CSSProperties} aria-hidden="true" />
              {l.name}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
