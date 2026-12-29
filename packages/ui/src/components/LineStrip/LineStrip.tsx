import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { Service } from "../ServiceBadge/ServiceBadge";
import { TrainChip } from "../TrainChip/TrainChip";
import { DelayTag } from "../DelayTag/DelayTag";
import { Icon } from "../Icon/Icon";
import { cx } from "../../lib/format";
import s from "./LineStrip.module.css";
import { LINE_STRIP_HEIGHT } from "./height";

export type LineStripStation = {
  id: string;
  name: string;
  /** Where the station sits along the line: 0 at San Francisco, 1 at Gilroy, by distance. */
  offset: number;
  /** An Express stop: drawn larger, as the map draws it. */
  express?: boolean;
  /** The station's page. Default `/stations/<id>`. */
  href?: string;
};

export type LineStripProvenance = "live" | "schedule" | "illustrative";
/** What the hidden list names: a provenance, or a position estimated from 511's stop times. */
export type LineStripSource = LineStripProvenance | "estimated";

export type LineStripTrain = {
  train: number | string;
  /** Where the train is along the line, 0–1, on the same scale as the stations. */
  offset: number;
  direction: "sb" | "nb";
  service: Service;
  /** The service in words when it isn't one of the three the marks draw: "South County", "Weekend Local". */
  serviceName?: string;
  /** Minutes late, from 511. Leave out when the feed says nothing: the timetable alone can't say a train is late. */
  delayMinutes?: number;
  /** Where the position came from: 511 (`live`, drawn solid), the timetable (`schedule`, hollow), or a fixture (`illustrative`, solid). */
  provenance: LineStripProvenance;
  /**
   * The position is estimated from 511's stop times rather than reported (the live service does this when 511's
   * position contradicts its own stop updates): drawn hollow, like the timetable's estimates, and said so in words.
   */
  estimated?: boolean;
  /** Where it is, in words: "between Millbrae and San Mateo", "at Palo Alto". Worked out from `offset` when left out. */
  where?: string;
};

export type LineStripAlert = {
  stationId: string;
  /** A word or two: "Delays", "Elevator out". */
  label: string;
};

export type LineStripProps = {
  /** San Francisco to Gilroy, each with its offset along the line. */
  stations: LineStripStation[];
  /** The trains on the line. Leave out while they load: the hidden list then says nothing rather than "no trains". */
  trains?: LineStripTrain[];
  /** The rider's two stations: the segment between them is drawn thick and labelled "Your trip". */
  trip?: { from: string; to: string };
  /** A glyph and a word at affected stations. */
  alerts?: LineStripAlert[];
  /** How the hidden list says where each position came from. Defaults: "live from 511", "estimated from the timetable", "illustrative", and for an `estimated` train "estimated from 511's stop times". */
  sourceText?: Partial<Record<LineStripSource, string>>;
  /** The width (px) train numbers are laid out for until the strip has measured itself, as on the server. Default 560. */
  width?: number;
  className?: string;
};


/** Inset of the line from the strip's edges, px, so the terminals' marks aren't clipped. */
const PAD = 10;
const ROW = { sbLabel: 0, sbFar: 20, sbNear: 42, line: 86, nbNear: 110, nbFar: 132, nbLabel: 158, name1: 178, name2: 196 } as const;
/** How close (as a share of the line) a train must be to a station to be "at" it in words. */
const AT = 0.0025;
const SOURCE: Record<LineStripSource, string> = { live: "live from 511", schedule: "estimated from the timetable", illustrative: "illustrative", estimated: "estimated from 511's stop times" };
const SERVICE: Record<Service, string> = { express: "Express", limited: "Limited", local: "Local" };

const x = (offset: number) => `calc(${PAD}px + ${offset} * (100% - ${2 * PAD}px))`;
/** A left edge `dx` px from a point on the line, so it follows the strip's real width (the layout used an assumed one). */
const along = (offset: number, dx: number) => `calc(${PAD}px + ${offset} * (100% - ${2 * PAD}px) + ${Math.round(dx * 10) / 10}px)`;
const px = (offset: number, w: number) => PAD + offset * (w - 2 * PAD);
/** Archivo at 12px/700 averages about 6.9px a character; mono 11px/800 6.7px. Enough to keep labels apart. */
const textWidth = (text: string) => Math.ceil(text.length * 6.9);
/** A TrainChip `sm` (32px at least, plus 5px of padding each side) and its DelayTag. */
const chipWidth = (t: LineStripTrain) => Math.max(32, String(t.train).length * 6.7) + 10 + (t.delayMinutes && t.delayMinutes > 0 ? 6 + String(Math.round(t.delayMinutes)).length * 7.5 + 8 : 0);

/** Where a station sits in its pointer cell (which spans `a`..`b` of the line), as a share of the cell: `(offset − a) / (b − a)`. */
function bubbleShare(a: number, offset: number, b: number): string {
  return `${Math.round(((offset - a) / (b - a)) * 100000) / 1000}%`;
}

/** "at Palo Alto" or "between Millbrae and San Mateo" (in the order the train meets them), from an offset. */
export function lineWhere(stations: LineStripStation[], offset: number, direction: "sb" | "nb"): string {
  const sorted = [...stations].sort((a, b) => a.offset - b.offset);
  const at = sorted.find((st) => Math.abs(st.offset - offset) <= AT);
  if (at) return `at ${at.name}`;
  const next = sorted.findIndex((st) => st.offset > offset);
  if (next <= 0) return `at ${(next === 0 ? sorted[0] : sorted[sorted.length - 1]).name}`;
  const [a, b] = [sorted[next - 1], sorted[next]];
  return direction === "sb" ? `between ${a.name} and ${b.name}` : `between ${b.name} and ${a.name}`;
}

/** The sentence the hidden list says for a train: "Express 513 southbound, between Millbrae and San Mateo, 4 min late, live from 511." */
export function trainSentence(t: LineStripTrain, stations: LineStripStation[], sourceText: Partial<Record<LineStripSource, string>> = {}): string {
  const late = t.delayMinutes && t.delayMinutes > 0 ? `, ${Math.round(t.delayMinutes)} min late` : "";
  const where = t.where ?? lineWhere(stations, t.offset, t.direction);
  const source: LineStripSource = t.estimated && t.provenance !== "schedule" ? "estimated" : t.provenance;
  return `${t.serviceName ?? SERVICE[t.service]} ${t.train} ${t.direction === "sb" ? "southbound" : "northbound"}, ${where}${late}, ${sourceText[source] ?? SOURCE[source]}.`;
}

type Placed = { t: LineStripTrain; row: "near" | "far" | null; left: number };

/** Train numbers in two rows per lane, nearest the line first; a number with no room is left off (the dot stays). */
function placeChips(trains: LineStripTrain[], w: number): Placed[] {
  const out: Placed[] = [];
  for (const dir of ["sb", "nb"] as const) {
    const ends = { near: -Infinity, far: -Infinity };
    for (const t of trains.filter((t) => t.direction === dir).sort((a, b) => a.offset - b.offset)) {
      const cw = chipWidth(t);
      const left = Math.min(Math.max(0, px(t.offset, w) - 16), Math.max(0, w - cw));
      const row = left >= ends.near + 4 ? "near" : left >= ends.far + 4 ? "far" : null;
      if (row) ends[row] = left + cw;
      out.push({ t, row, left });
    }
  }
  return out;
}

type Label = { key: string; text: string; at: number; anchor: "start" | "middle" | "end"; kind: "name" | "trip" | "alert"; row?: 1 | 2; left?: number };

/** The names under the line: the rider's stations, the terminals, "Your trip", alerts and Express stops, in two rows; one with no room is left off. */
function placeLabels(labels: Label[], w: number): Label[] {
  const rows: [number, number][][] = [[], []];
  const placed: Label[] = [];
  for (const l of labels) {
    const lw = textWidth(l.text) + (l.kind === "alert" ? 16 : 0);
    const cx0 = px(l.at, w);
    const left = Math.min(Math.max(0, l.anchor === "start" ? cx0 - PAD : l.anchor === "end" ? cx0 + PAD - lw : cx0 - lw / 2), Math.max(0, w - lw));
    const fits = (r: [number, number][]) => r.every(([a, b]) => left + lw + 8 <= a || left >= b + 8);
    const row = fits(rows[0]) ? 1 : fits(rows[1]) ? 2 : null;
    if (!row) continue;
    rows[row - 1].push([left, left + lw]);
    placed.push({ ...l, row, left });
  }
  return placed;
}

/**
 * The line drawn straight, San Francisco at the left and Gilroy at the right, with stations spaced by distance and
 * the trains on it in two lanes: southbound above the line, northbound below. Everything drawn is aria-hidden; a
 * hidden list says the same in words, and every station is a link to its page.
 */
export function LineStrip({ stations, trains, trip, alerts = [], sourceText = {}, width = 560, className }: LineStripProps) {
  const root = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(width);
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    setW(el.clientWidth || width);
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => setW(el.clientWidth || width));
    ro.observe(el);
    return () => ro.disconnect();
  }, [width]);

  const sorted = [...stations].sort((a, b) => a.offset - b.offset);
  const byId = new Map(sorted.map((st) => [st.id, st]));
  const first = sorted[0], last = sorted[sorted.length - 1];
  const from = trip ? byId.get(trip.from) : undefined, to = trip ? byId.get(trip.to) : undefined;
  const tripSpan = from && to && from !== to ? [Math.min(from.offset, to.offset), Math.max(from.offset, to.offset)] as const : null;
  const alertsAt = new Map<string, string[]>();
  for (const a of alerts) if (byId.has(a.stationId)) alertsAt.set(a.stationId, [...(alertsAt.get(a.stationId) ?? []), a.label]);

  // Labels in priority order: alerts, the rider's stations, the terminals, "Your trip", then the other Express stops, which
  // take only the room that is left. An alert's words win their place over a station's name (colour alone can't say it);
  // a stop whose alert still has no room gets a glyph on the line.
  const anchor = (st: LineStripStation): Label["anchor"] => (st === first ? "start" : st === last ? "end" : "middle");
  const name = (st: LineStripStation) => ({ key: `n-${st.id}`, text: st.name, at: st.offset, anchor: anchor(st), kind: "name" as const });
  const labels = placeLabels([
    ...[...alertsAt].map(([id, words]) => ({ key: `a-${id}`, text: words.join(", "), at: byId.get(id)!.offset, anchor: anchor(byId.get(id)!), kind: "alert" as const })),
    ...[from, to].filter((st): st is LineStripStation => Boolean(st)).filter((st, i, all) => all.indexOf(st) === i).map(name),
    ...[first, last].filter((st) => st !== from && st !== to).map(name),
    ...(tripSpan ? [{ key: "trip", text: "Your trip", at: (tripSpan[0] + tripSpan[1]) / 2, anchor: "middle" as const, kind: "trip" as const }] : []),
    ...sorted.filter((st) => st.express && ![from, to, first, last].includes(st)).map(name),
  ], w);
  const labelled = new Set(labels.map((l) => l.key));
  const chips = trains ? placeChips(trains, w) : [];

  return (
    <div ref={root} className={cx(s.root, className)} style={{ height: LINE_STRIP_HEIGHT }}>
      <div className={s.drawing} aria-hidden="true">
        <span className={cx(s.lane, s.sbLabel)} style={{ top: ROW.sbLabel }}>Southbound <Arrow dir="sb" /></span>
        <span className={cx(s.lane, s.nbLabel)} style={{ top: ROW.nbLabel }}><Arrow dir="nb" /> Northbound</span>

        <span className={s.line} style={{ top: ROW.line, left: x(0), right: `${PAD}px` }} />
        {tripSpan ? <span className={s.tripLine} style={{ top: ROW.line, left: x(tripSpan[0]), width: `calc(${tripSpan[1] - tripSpan[0]} * (100% - ${2 * PAD}px))` }} /> : null}
        {sorted.map((st) => (
          <span key={st.id} className={cx(s.stop, st.express && s.express, (st === from || st === to) && s.yours, alertsAt.has(st.id) && s.alerted)} style={{ top: ROW.line, left: x(st.offset) }}>
            {alertsAt.has(st.id) && !labelled.has(`a-${st.id}`) ? <Icon name="alert" size={16} className={s.stopGlyph} /> : null}
          </span>
        ))}

        {/* Hairlines from each named stop down to its name, under everything else. */}
        {labels.filter((l) => l.kind !== "trip").map((l) => (
          <span key={`k-${l.key}`} className={cx(s.leader, l.kind === "alert" && s.leaderAlert)} style={{ top: ROW.line + 7, height: (l.row === 1 ? ROW.name1 : ROW.name2) - ROW.line - 9, left: x(l.at) }} />
        ))}
        {chips.map(({ t }) => (
          <span key={`d-${t.direction}-${t.train}`} className={cx(s.train, s[t.direction], s[t.service], t.provenance === "schedule" || t.estimated ? s.hollow : s.solid)}
            style={{ top: t.direction === "sb" ? ROW.line - 16 : ROW.line + 16, left: x(t.offset) }} />
        ))}
        {chips.filter((c) => c.row).map(({ t, row, left }) => (
          <span key={`c-${t.direction}-${t.train}`} className={s.chip}
            style={{ top: t.direction === "sb" ? (row === "near" ? ROW.sbNear : ROW.sbFar) : (row === "near" ? ROW.nbNear : ROW.nbFar), left: along(t.offset, left - px(t.offset, w)) }}>
            <TrainChip number={t.train} service={t.service} size="sm" />
            {t.delayMinutes && t.delayMinutes > 0 ? <DelayTag minutes={t.delayMinutes} className={s.late} /> : null}
          </span>
        ))}

        {labels.map((l) => (
          <span key={l.key} className={cx(s.label, l.kind === "trip" && s.labelTrip, l.kind === "alert" && s.labelAlert)} style={{ top: l.row === 1 ? ROW.name1 : ROW.name2, left: along(l.at, (l.left ?? 0) - px(l.at, w)) }}>
            {l.kind === "alert" ? <AlertGlyph /> : null}{l.text}
          </span>
        ))}

        {/* Pointer targets: each station's stretch of the line, 44px tall, named on hover. The keyboard uses the list below. */}
        <span className={s.cells} style={{ top: ROW.line - 22 }}>
          {sorted.map((st, i) => {
            const first = i === 0, lastCell = i === sorted.length - 1;
            const a = first ? 0 : (sorted[i - 1].offset + st.offset) / 2;
            const b = lastCell ? 1 : (st.offset + sorted[i + 1].offset) / 2;
            // The ends reach PAD past the terminal, so its edge is the strip's edge.
            const left = first ? `calc(${x(st.offset)} - ${PAD}px)` : x(a);
            const right = lastCell ? `calc(${x(st.offset)} + ${PAD}px)` : x(b);
            // Percentages inside the cell mean the cell's width, so place the bubble by its share of the cell's stretch.
            const bubbleLeft = first ? `${PAD}px` : lastCell ? `calc(100% - ${PAD}px)` : bubbleShare(a, st.offset, b);
            return (
              <a key={st.id} tabIndex={-1} href={st.href ?? `/stations/${st.id}`} className={s.cell} style={{ left, width: `calc(${right} - ${left})` }}>
                <span className={cx(s.bubble, st.offset < 0.12 ? s.bubbleStart : st.offset > 0.88 ? s.bubbleEnd : undefined)}
                  style={{ left: bubbleLeft }}>{st.name}</span>
              </a>
            );
          })}
        </span>
      </div>

      {trains ? (
        <ol className="ct-sr" aria-label="Trains on the line now, San Francisco to Gilroy">
          {trains.length ? [...trains].sort((a, b) => a.offset - b.offset).map((t) => (
            <li key={`l-${t.direction}-${t.train}`}>{trainSentence(t, sorted, sourceText)}</li>
          )) : <li>No trains on the line right now.</li>}
        </ol>
      ) : null}
      <ul className={s.stations} aria-label="Stations, San Francisco to Gilroy">
        {sorted.map((st) => (
          <li key={st.id}>
            <a className={cx(s.stationLink, st.offset < 0.12 ? s.bubbleStart : st.offset > 0.88 ? s.bubbleEnd : undefined)} href={st.href ?? `/stations/${st.id}`} style={{ left: x(st.offset), top: ROW.line - 22 } as CSSProperties}>
              {st.name}
              <span className="ct-sr">
                {st.express ? ", Express stop" : ""}
                {st === from ? ", where your trip starts" : st === to ? ", where your trip ends" : ""}
                {alertsAt.has(st.id) ? `, ${alertsAt.get(st.id)!.join(", ")}` : ""}
              </span>
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Arrow({ dir }: { dir: "sb" | "nb" }) {
  return (
    <svg className={s.arrow} viewBox="0 0 16 10" width="16" height="10" focusable="false">
      <path d={dir === "sb" ? "M1 5h13M10 1.5L14 5l-4 3.5" : "M15 5H2M6 1.5L2 5l4 3.5"} />
    </svg>
  );
}

function AlertGlyph() {
  return (
    <svg className={s.alertGlyph} viewBox="0 0 12 12" width="12" height="12" focusable="false">
      <path d="M6 1.2L11.2 10.5H.8z" />
      <path className={s.alertMark} d="M6 4.6v2.8M6 8.9v.1" />
    </svg>
  );
}
