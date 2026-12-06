import { cx } from "../../lib/format";
import s from "./Toggle.module.css";

export type ToggleProps = {
  /** Visible label; also the switch's accessible name. */
  label: string;
  /** Optional second line under the label. */
  description?: string;
  /** Render only the track: the label and description move into screen-reader-only text, so the switch keeps its name. For a row whose heading already names it on screen. */
  hideLabel?: boolean;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  className?: string;
};

/** An on/off switch: a real button with role="switch", a 44×26 track that turns signal red, and a visible label. */
export function Toggle({ label, description, hideLabel = false, checked, onChange, disabled = false, className }: ToggleProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      className={cx(s.root, checked && s.on, hideLabel && s.bare, "ct-motion", className)}
      onClick={() => onChange(!checked)}
    >
      {hideLabel ? (
        <span className="ct-sr">{label}{description ? ` ${description}` : null}</span>
      ) : (
        <span className={s.text}>
          <span className={s.label}>{label}</span>
          {description ? <span className={s.description}>{description}</span> : null}
        </span>
      )}
      <span className={s.track} aria-hidden="true"><span className={s.knob} /></span>
    </button>
  );
}
