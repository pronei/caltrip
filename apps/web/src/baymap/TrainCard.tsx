// A card for any train, beside it on the map while the pointer rests on it (or its button in the trains list has
// keyboard focus), and the timeliness block it shares with the picked train's card. Built to the Map pane canvas,
// boards 53 to 58, 68 (every state), 74 (Timeliness) and 75 (HoverCard). The card is aria-hidden: a train's button
// says all of it in its label, and the picked card has the 7 / 30 choice for the keyboard. It loads with the map's
// lazy chunk (./chrome.ts); the controller places its host beside the train every frame (TrainCard.place.ts).
import type { NetworkVehicle } from "@caltrip/data/live/browser";
import type { TrainHistoryFile } from "@caltrip/data/live/history";
import { SYSTEM_NAME, type SystemId } from "@caltrip/data/network";
import { DelayTag, SegmentedControl, TimeDisplay, TrainChip, usePresence, type TrainMark } from "@caltrip/ui";
import { useId, type ComponentType } from "react";
import type { Corridor } from "../map/corridor";
import type { MapVehicle } from "../map/model";
import type * as Chips from "./chips";
import { HISTORY_SOURCE, REPLAY_SOURCE, pacificDate, timeliness, type Span } from "./history";
import { swatchColor } from "./network";
import type { NextStop } from "./pane/Picked";
import type { Timetable } from "./timetable";
import type * as Words from "./words";
import s from "./TrainCard.module.css";

const SPANS = [{ id: "7", label: "7 days" }, { id: "30", label: "30 days" }];

export type TimelinessProps = {
  train: number;
  /** The file; undefined while it loads, null when it couldn't (the block then says so). */
  file: TrainHistoryFile | null | undefined;
  span: Span;
  onSpan(span: Span): void;
  /** The page's clock (ms): today is its Pacific service day. */
  now: number;
  /** In the hover card: its 7 / 30 is the pointer's alone (the picked card has the keyboard's). */
  pointerOnly?: boolean;
  /** No rule above it: the picked card draws its own. */
  flush?: boolean;
};

/** "How it has run": the 7 / 30 choice and the chosen span in words with figures, and where they come from. */
export function Timeliness({ train, file, span, onSpan, now, pointerOnly, flush }: TimelinessProps) {
  const uid = useId();
  const [hid, pid] = [`${uid}h`, `${uid}p`];
  const w = file ? timeliness(file, train, span, pacificDate(now)) : null;
  return (
    <section className={cx(s.tl, flush && s.flush)} aria-labelledby={hid} data-timeliness={span}>
      <div className={s.tlHead}>
        <h4 id={hid} className={cx("ct-text-label", s.tlH)}>How it has run</h4>
        <SegmentedControl className={s.seg} label="How far back" items={SPANS.map((x) => ({ ...x, controls: pid }))} value={span} onChange={(id) => onSpan(id as Span)} pointerOnly={pointerOnly} />
      </div>
      <div id={pid} role="tabpanel" aria-labelledby={hid} data-history={w?.kind ?? (file === undefined ? "loading" : "none")}>
        {w?.kind === "figures" ? (
          <p className={s.line}>
            {w.lead}On time <span className={s.mono}>{w.onTime}</span> of <span className={s.mono}>{w.of}</span> {w.of === 1 ? "day" : "days"}
            {w.typically ? <><span aria-hidden="true"> · </span><span className="ct-sr">, </span>{w.typically[0]}{w.typically[1] ? <span className={s.mono}>{w.typically[1]}</span> : null}{w.typically[2]}</> : null}
          </p>
        ) : w?.kind === "few" ? (
          <p className={s.line}><strong>Not enough history yet</strong></p>
        ) : w?.kind === "cancelled" ? (
          w.lead ? <p className={s.line}>{w.lead.replace(/: $/, "")}</p> : null
        ) : (
          <p className={s.line}>{file === undefined ? "Loading how it has run…" : "How it has run isn’t available right now."}</p>
        )}
        {w && "extra" in w && w.extra ? <p className={s.extra}>{w.extra}</p> : null}
      </div>
      {file ? <p className={s.src}>{file.source === "replay" ? REPLAY_SOURCE : HISTORY_SOURCE}</p> : null}
    </section>
  );
}

/** "How a train has run is kept for Caltrain only: BART’s trains don’t keep a number from day to day." */
export function noHistoryWords(system: SystemId): string {
  return system === "ferry"
    ? "How a boat has run is kept for Caltrain’s trains only: ferry sailings don’t keep a number from day to day."
    : `How a train has run is kept for Caltrain only: ${SYSTEM_NAME[system]}’s trains don’t keep a number from day to day.`;
}

const cx = (...c: (string | false | undefined)[]) => c.filter(Boolean).join(" ");
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Minutes from the timetable's "HH:MM" to the expected "HH:MM", across midnight either way. */
function minutesLate(expected: string, scheduled: string): number {
  const m = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  return ((((m(expected) - m(scheduled)) % 1440) + 2160) % 1440) - 720;
}

type CaltrainNext = { station: string; at: string; late?: number; byTimetable: boolean; illustrative: boolean };

/**
 * A Caltrain train's next stop for its card: 511's expected time from the network view and how late that is against
 * the timetable, or (without one, or a train only the timetable places) the picked card's own way (nextStopOf). At an
 * end of its run the network view's next stop is the one it is at: the picked card's way then too, so the two agree.
 */
export function caltrainNext(v: MapVehicle, net: NetworkVehicle | undefined, t: Timetable | null, corridor: Corridor, parts: CardParts): CaltrainNext | null {
  if (net?.next && !v.runEnd && net.source !== "timetable" && Number.isFinite(Date.parse(net.next.at))) {
    const at = parts.HHMM.format(Date.parse(net.next.at));
    const stop = t?.schedule.train(v.train)?.stops.find((x) => x.stationId === net.next!.station);
    const scheduled = stop?.arrives ?? stop?.departs;
    return { station: corridor.station(net.next.station)?.name ?? net.next.station, at, late: scheduled ? minutesLate(at, scheduled) : undefined, byTimetable: false, illustrative: net.provenance === "illustrative" };
  }
  const n = parts.timetableNext(v);
  return n ? { station: n.station, at: n.at, late: n.delayMinutes, byTimetable: n.source === "schedule", illustrative: n.source === "illustrative" } : null;
}

/**
 * What the card shares with the pane, handed in by the island so this lazy chunk imports none of the pane's modules:
 * one it reached would leave the pane's shared chunk for a chunk of its own, in every map page's first script. The kind
 * tile, a train's next stop by the timetable (nextStopOf, with the scenario's illustrative delay) for when the network
 * view doesn't place it, the trains' words (./words), their marks (./chips) and the kit's TrainMark, which the pane's
 * shared chunk holds.
 */
export type CardParts = Pick<typeof Words, "caltrainTitle" | "HHMM" | "howKnown" | "otherTrainParts" | "whereIs"> &
  Pick<typeof Chips, "markState" | "netMarkState"> & {
    Kind: ComponentType<{ system: SystemId }>;
    TrainMark: typeof TrainMark;
    timetableNext(v: MapVehicle): NextStop | null;
  };

export type TrainCardProps = {
  /** Shown: the card Arrives; set false and it Departs (usePresence), with the props it last had. */
  open: boolean;
  reduced: boolean;
  /** Caltrain's train, as the chips and the list have it. */
  caltrain?: MapVehicle;
  /** The network view's vehicle: any other system's train, and Caltrain's next stop when 511 places it. */
  net?: NetworkVehicle;
  corridor: Corridor;
  timetable: Timetable | null;
  now: number;
  parts: CardParts;
  stationName(id: string): string | undefined;
  lineOf(id: string): { name: string; color: string } | undefined;
  feedOf(system: SystemId): string;
} & Pick<TimelinessProps, "file" | "span" | "onSpan">;

export function TrainCard(p: TrainCardProps) {
  const { present, leaving, done } = usePresence(p.open);
  if (!present) return null;
  // Doors toward its train: the side is the host's (data-card-side, set by the controller), read by the CSS.
  return (
    <div
      className={cx(s.card, !p.reduced && (leaving ? "ct-depart" : "ct-arrive"))}
      data-train-card=""
      data-open={p.open ? "" : undefined}
      onAnimationEnd={(e) => e.target === e.currentTarget && done()}
    >
      {p.caltrain ? <CaltrainBody {...p} v={p.caltrain} /> : p.net ? <OtherBody {...p} v={p.net} /> : null}
    </div>
  );
}

function CaltrainBody(p: TrainCardProps & { v: MapVehicle }) {
  const { v } = p;
  const next = caltrainNext(v, p.net, p.timetable, p.corridor, p.parts);
  const { Kind, TrainMark, caltrainTitle, whereIs, howKnown, markState } = p.parts;
  return (
    <>
      <div className={s.head}>
        <Kind system="caltrain" />
        <TrainChip number={v.train} service={v.service === "express" || v.service === "limited" ? v.service : "local"} size="sm" />
        <p className={s.title}>{caltrainTitle(v)}</p>
      </div>
      <p className={s.where}>{capital(whereIs(p.corridor, v))}</p>
      {next ? (
        <div className={s.next}>
          <span className={cx("ct-text-label", s.nextLabel)}>Next</span>
          <span className={s.stop}>{next.station}</span>
          <TimeDisplay time={next.at} />
          {next.byTimetable ? <span className={s.quiet}>by the timetable</span>
            : next.late !== undefined && next.late < 0 ? <span className={s.early}>{-next.late} min early</span>
            : <DelayTag minutes={next.late} compact />}
          {next.illustrative ? <span className={s.quiet}>illustrative</span> : null}
        </div>
      ) : null}
      <p className={s.how}><span className={s.mark} aria-hidden="true"><TrainMark state={markState(v, p.now)} /></span>{capital(howKnown(v, p.now))}</p>
      <Timeliness train={v.train} file={p.file} span={p.span} onSpan={p.onSpan} now={p.now} pointerOnly />
    </>
  );
}

function OtherBody(p: TrainCardProps & { v: NetworkVehicle }) {
  const { v } = p;
  const { Kind, TrainMark, otherTrainParts, netMarkState } = p.parts;
  const said = otherTrainParts(v, p.stationName, p.lineOf, p.feedOf(v.system), p.now);
  const line = p.lineOf(v.line);
  return (
    <>
      <div className={s.head}>
        <Kind system={v.system} />
        {line?.name ? <span className={s.swatch} style={{ background: swatchColor(v.system, line.color) }} aria-hidden="true" /> : null}
        <p className={s.title}>{said.title}</p>
      </div>
      {said.where ? <p className={s.where}>{capital(said.where)}</p> : null}
      {said.next ? (
        <div className={s.next}>
          <span className={cx("ct-text-label", s.nextLabel)}>Next</span>
          <span className={s.stop}>{said.next.station}</span>
          {said.next.at ? <>{said.next.estimate ? <span className={s.quiet}>about</span> : null}<TimeDisplay time={said.next.at} /></> : null}
        </div>
      ) : null}
      <p className={s.how}><span className={s.mark} aria-hidden="true"><TrainMark state={netMarkState(v, p.now)} system={v.system} /></span>{capital(said.how)}</p>
      <p className={s.none}>{noHistoryWords(v.system)}</p>
    </>
  );
}
