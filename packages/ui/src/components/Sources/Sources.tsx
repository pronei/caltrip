import type { ReactNode } from "react";
import { cx, formatAge } from "../../lib/format";
import { usePopover } from "../../lib/popover";
import { LiveMark, type LiveState } from "../LiveMark/LiveMark";
import s from "./Sources.module.css";

export type SourcesProps = {
  /** What the numbers on the screen are; the mark's shape and the button's words follow it. */
  state: LiveState;
  /** Seconds since the screen's main source was current. Left out of the words for `timetable` and `illustrative`. */
  ageSeconds?: number | null;
  /** For `partly`: which source is late, as it reads before "late": "alerts", "VTA". */
  late?: string;
  /** The first word when it isn't the state's own: "Last copy" for a kept copy on a device that is online. */
  word?: string;
  /** The short words, where a phone's header has no room: "Live · 8 s", "Alerts late". */
  compact?: boolean;
  /** Which edge of the trigger the card lines up with: `end` when the trigger is at the right of its row. It moves inwards to stay on screen. */
  align?: "start" | "end";
  /** Draws no ground behind the trigger, for one that already sits on a floating surface (the map's header). */
  bare?: boolean;
  /** A press outside an opened card only closes it, and doesn't reach what is under it (the map). */
  shield?: boolean;
  /** Milliseconds a fine pointer rests on the trigger (or the keyboard focuses it) before the card opens. Default 350. */
  delay?: number;
  /** The card: a SourcesCard. In the page from the first render, hidden while closed. */
  children?: ReactNode;
  className?: string;
};

const WORD: Record<LiveState, string> = { live: "Live", partly: "Live", stale: "Stale", timetable: "Timetable", offline: "Offline", illustrative: "Illustrative" };
/** The live label as a button: the mark, its words, their age and a chevron, opening the card that says where the screen's data comes from. */
export function Sources({ state, ageSeconds, late = "one source", word = WORD[state], compact, align = "start", bare, shield, delay, children, className }: SourcesProps) {
  const pop = usePopover(delay);
  const partly = state === "partly";
  const aged = state !== "timetable" && state !== "illustrative" && ageSeconds != null;
  const age = aged && !(partly && compact) ? formatAge(ageSeconds) : null;
  const running = state === "live" || partly;
  const words = partly && compact ? `${late[0]!.toUpperCase()}${late.slice(1)} late` : word;
  const tardy = partly && !compact ? `, ${late} late` : "";
  // The age ticks, so it stands beside the button and not in it: the button's name holds still while it has focus, and
  // always contains what the button shows (WCAG 2.5.3). The hidden text repeats the words, since a name made of both
  // would read "Live . Where": text out of flow gets a space before it. The button's ::after covers the whole pill.
  return (
    <span {...pop.rootProps} className={cx(s.root, bare && s.bare, className)}>
      {shield && pop.pinned ? <span className={s.shield} onClick={() => pop.close(true)} /> : null}
      <span className={cx(s.pill, state === "live" && (compact ? s.holdShort : s.hold))}>
        <button {...pop.buttonProps} className={s.button}>
          <LiveMark state={state} />
          <span aria-hidden="true">{words}</span>
          <span className="ct-sr">{words}{tardy}. Where this data comes from</span>
        </button>
        <span className={s.since}>
          {age ? <> · <span className={s.age}>{age}</span>{running && !compact ? " ago" : null}</> : null}
          {tardy ? <span aria-hidden="true">{tardy}</span> : null}
        </span>
        <svg className={s.chevron} viewBox="0 0 12 12" aria-hidden="true" focusable="false"><path d="M2.5 4.5 6 8l3.5-3.5" /></svg>
      </span>
      <div {...pop.panelProps} aria-label="Where this data comes from" className={cx(s.card, s[align], pop.above && s.above)}>{children}</div>
    </span>
  );
}
