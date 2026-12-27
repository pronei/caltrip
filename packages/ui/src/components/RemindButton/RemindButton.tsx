import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "../Button/Button";
import { Icon } from "../Icon/Icon";
import { cx, splitClock } from "../../lib/format";
import { carry, tick, useRoll } from "../../lib/motion";
import s from "./RemindButton.module.css";

/** Where a reminder stands. The app owns the moves between them; the components only draw each one. */
export type RemindState = "rest" | "asking" | "saving" | "set" | "blocked" | "unavailable" | "offline" | "failed";

export type RemindButtonProps = {
  state: RemindState;
  /** When the reminder rings, "HH:MM" on the line's clock. Shown while `set`; without it the button reads "Reminder set". */
  at?: string;
  /** A press. Not called while asking, saving or offline, or while `disabled`. */
  onPress: () => void;
  /** Nothing to press in this state (the train is cancelled): `aria-disabled` and drawn as offline is, but it keeps its place in the tab order. */
  disabled?: boolean;
  className?: string;
};

export type RemindNoteProps = {
  state: RemindState;
  /** Minutes before the departure that the reminder rings. */
  lead: number;
  /** The leads to offer, in minutes. While `set` they sit behind Change; while `failed` they are open (a train too close for the lead asked). */
  leads?: number[];
  onLeadChange?: (m: number) => void;
  /** One sentence: what happened and what to do about it. */
  help?: ReactNode;
  /** A calendar file (a Blob URL or a path), offered as a download. */
  calendarHref?: string;
  /** The file's name: "caltrip-train-526.ics". */
  calendarDownload?: string;
  /** Shows Try again while `failed`. */
  onRetry?: () => void;
  className?: string;
};

const WORDS: Record<Exclude<RemindState, "set">, string> = {
  rest: "Remind me",
  asking: "Allow notifications…",
  saving: "Setting…",
  blocked: "Notifications are off",
  unavailable: "Can't remind here",
  offline: "Offline",
  failed: "Couldn't set it",
};
/** Every label at once, one a line: a hidden copy holds the button at the widest, whatever font is loaded. */
const WIDEST = Object.values(WORDS).join("\n");
const BUSY: readonly RemindState[] = ["asking", "saving", "offline"];
const SLASHED: readonly RemindState[] = ["blocked", "unavailable", "offline"];

const useIsoLayoutEffect = typeof document !== "undefined" ? useLayoutEffect : useEffect;

/** The state this one replaced, or undefined until the first change: nothing moves on mount. */
function useCameFrom(state: RemindState): RemindState | undefined {
  const [seen, setSeen] = useState<{ state: RemindState; from?: RemindState }>({ state });
  if (seen.state !== state) {
    const next = { state, from: seen.state };
    setSeen(next);
    return next.from;
  }
  return seen.from;
}

/** A hung bell, drawn for this control: yoke, flared body, clapper. Set fills the body; a slash means it can't ring. */
function Bell({ state, swing }: { state: RemindState; swing: boolean }) {
  return (
    <svg className={cx(s.bell, state === "set" && s.filled, swing && "ct-swing")} viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false">
      <path d="M9.6 3h4.8M12 3v2.4" />
      <path className={s.body} d="M4.8 17.6c1.7-1.5 2.4-3.4 2.4-6.2V10a4.8 4.8 0 0 1 9.6 0v1.4c0 2.8.7 4.7 2.4 6.2z" />
      <path d="M10 20.9h4" />
      {SLASHED.includes(state) ? <><path className={s.gap} d="M4 4.5 20 20.5" /><path d="M4 4.5 20 20.5" /></> : null}
    </svg>
  );
}

/** The time it rings: the text swaps at once, and a new time travels 8px. */
function At({ time }: { time: string }) {
  const { clock, meridiem } = splitClock(time);
  const [hours, minutes] = clock.split(":");
  const ref = useRoll<HTMLTimeElement>(time);
  return <time ref={ref} className={s.time} dateTime={time.length === 5 ? time : undefined}>{hours}<span className={s.colon}>:</span>{minutes}<span className={s.meridiem}> {meridiem}</span></time>;
}

/** The Remind me button: one bell and one label cell that never changes width, from "Remind me" to the time it rings. */
export function RemindButton({ state, at, onPress, disabled = false, className }: RemindButtonProps) {
  const from = useCameFrom(state);
  const moved = from !== undefined;
  const set = state === "set";
  const inert = disabled || BUSY.includes(state);
  const glyph = useRef<HTMLSpanElement>(null);
  const key = `remind-bell-${useId()}`;
  const last = useRef(state);

  // The label is centred with its bell, so a new label moves the bell: it glides there. Any other commit only records its place.
  useIsoLayoutEffect(() => {
    const changed = last.current !== state;
    last.current = state;
    if (glyph.current) carry(glyph.current, key, !changed);
    if (changed && set) tick("land");
  });

  return (
    <Button
      variant="secondary"
      className={cx(s.root, "ct-motion", set && !disabled && s.set, inert && s.inert, (disabled || state === "offline") && s.off, className)}
      aria-pressed={set ? true : undefined}
      aria-disabled={inert ? true : undefined}
      onClick={() => { if (!inert) onPress(); }}
    >
      <span className={s.cell}>
        <span className={s.sizer} data-label={WIDEST} aria-hidden="true" />
        <span className={s.sizer} data-label="Reminder · " data-time="12:00" aria-hidden="true"><span className={s.sizerEnd} /></span>
        {/* The old word departs. A time never fades, so into and out of `set` the label swaps at once. */}
        {from !== undefined && from !== "set" && !set ? (
          <span key={`${from}-${state}`} className={s.out} data-state={from} aria-hidden="true"><span className={cx(s.word, "ct-depart")} data-label={WORDS[from]} /></span>
        ) : null}
        <span className={s.face} data-state={state}>
          <span ref={glyph} className={s.glyph}>
            {set && moved ? <span className={cx(s.ring, "ct-signal-once")} aria-hidden="true" /> : null}
            <Bell key={set ? "set" : "bell"} state={state} swing={set && moved} />
          </span>
          <span key={state} className={cx(s.label, moved && (set || from === "set" ? "ct-arrive-solid" : "ct-arrive ct-stagger"))}>
            {state !== "set" ? WORDS[state] : at ? <>Reminder · <At time={at} /></> : "Reminder set"}
          </span>
        </span>
      </span>
    </Button>
  );
}

/** The lead in the sentence: swaps at once and travels 8px, like any figure. */
function Lead({ minutes }: { minutes: number }) {
  const ref = useRoll<HTMLElement>(minutes);
  return <strong ref={ref} className={s.lead}>{minutes}</strong>;
}

/** The line under the actions: what a reminder will do, or why it can't and what to do instead. */
export function RemindNote({ state, lead, leads, onLeadChange, help, calendarHref, calendarDownload, onRetry, className }: RemindNoteProps) {
  const id = useId();
  const moved = useCameFrom(state) !== undefined;
  const set = state === "set";
  const [wanted, setWanted] = useState(false);
  const choices = onLeadChange && leads && leads.length > 0 ? leads : null;
  // Change belongs to a set reminder: leaving `set` closes it, so the next one starts closed.
  if (!set && wanted) setWanted(false);
  const showChoices = choices && (state === "failed" || (set && wanted));
  const retry = state === "failed" && onRetry;
  const change = set && choices;

  return (
    // Always in the page, so the sentence is announced when it changes. Not atomic: only what changed is read.
    <div className={cx(s.note, "ct-motion", className)} role="status" aria-atomic="false">
      {set ? (
        <p key="set" className={cx(s.text, moved && "ct-arrive-solid")}>
          Rings <Lead minutes={lead} /> min before it leaves
        </p>
      ) : null}
      {/* Solid: the sentence may hold a time or minutes, and figures never fade. */}
      {help ? <p key={`help-${state}`} className={cx(s.text, moved && "ct-arrive-solid")}>{help}</p> : null}
      {change || retry || calendarHref ? (
        <div className={s.links}>
          {change ? (
            <button type="button" className={cx(s.link, wanted && s.open)} aria-expanded={wanted} aria-controls={`${id}-leads`} onClick={() => setWanted((w) => !w)}>
              Change<span className="ct-sr"> how long before</span>
              <span className={s.chevron}><Icon name="chevron-down" size={20} /></span>
            </button>
          ) : null}
          {retry ? <button type="button" className={s.link} onClick={onRetry}>Try again</button> : null}
          {calendarHref ? (
            <a className={s.link} href={calendarHref} download={calendarDownload ?? ""}>
              <Icon name="download" size={20} />Add to calendar
            </a>
          ) : null}
        </div>
      ) : null}
      {/* The choices are figures, so they never fade: they travel in solid, and close at once. */}
      {change || showChoices ? (
        <fieldset
          id={`${id}-leads`}
          className={cx(s.leads, set && "ct-arrive-solid")}
          hidden={!showChoices}
          aria-live="off"
        >
          <legend className="ct-sr">Minutes before it leaves</legend>
          {choices!.map((m) => (
            <label key={m} className={cx(s.pill, m === lead && s.on)}>
              <input type="radio" className={s.radio} name={`${id}-lead`} value={m} checked={m === lead} onChange={() => onLeadChange!(m)} />
              <span className={s.minutes}>{m}</span> min
            </label>
          ))}
        </fieldset>
      ) : null}
    </div>
  );
}
