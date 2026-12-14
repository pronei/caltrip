// The Lines schematic diagram (WP30): one server-renderable SVG drawn from DiagramModel for any set of drawn lines,
// scaled to its three sizes (network, lines, stops) in CSS.
import type { SystemId } from "@caltrip/data/network";
import type { ReactNode } from "react";
import { cx } from "../../map/format";
import { shortcutPath } from "../camera";
import { swatchColor } from "../network";
import { lineShort, systemWord } from "./lineName";
import {
  buildLineRuns,
  buildOffsetSegments,
  defaultDrawn,
  LANE_GAP,
  roundedPathD,
  soloSystem,
  stationLanePoints,
  type DiagramLine,
  type DiagramModel,
  type DiagramSize,
} from "./model";
import { drawnMemberOf, placeNames, type PlacedName } from "./names";
import s from "./Diagram.module.css";

export type DiagramProps = {
  model: DiagramModel;
  /** Line ids drawn. Defaults to the usual four systems (`defaultDrawn(model)`). */
  drawn?: ReadonlySet<string>;
  /** Defaults to `"lines"`. */
  size?: DiagramSize;
  /** Drawn over the svg in the same box (stage 4's trains layer). */
  children?: ReactNode;
  className?: string;
};

/** Rendering order back-to-front so Caltrain always leads on top. */
const SYSTEM_Z: Record<SystemId, number> = {
  ferry: 0,
  rail: 1,
  vta: 2,
  muni: 3,
  bart: 4,
  caltrain: 5,
};

function fmt(n: number): string {
  return String(Math.round(n * 100) / 100);
}

/** Stroke colour for a drawn line: Caltrain is `--ct-ink`; others use their own colour or system token. */
function lineStrokeColor(line: Pick<DiagramLine, "system" | "color">): string {
  if (line.system === "caltrain") return "var(--ct-ink)";
  return swatchColor(line.system, line.color);
}

/** Spanning path `d` across a set of lane points (dot if 1 point, pill bar across min..max if > 1). */
function spanPathD(pts: [number, number][]): { d: string; cx: number; cy: number } {
  if (pts.length === 0) return { d: "", cx: 0, cy: 0 };
  if (pts.length === 1) {
    const [x, y] = pts[0]!;
    return { d: `M${fmt(x)} ${fmt(y)}h0.01`, cx: x, cy: y };
  }
  // Find the two points furthest apart (exact endpoints of a collinear bar or join bar).
  let a = pts[0]!;
  let b = pts[0]!;
  let best = -1;
  for (let i = 0; i < pts.length; i++) {
    for (let j = i + 1; j < pts.length; j++) {
      const d = Math.hypot(pts[j]![0] - pts[i]![0], pts[j]![1] - pts[i]![1]);
      if (d > best) {
        best = d;
        a = pts[i]!;
        b = pts[j]!;
      }
    }
  }
  const cx = (a[0] + b[0]) / 2;
  const cy = (a[1] + b[1]) / 2;
  if (best < 0.2) return { d: `M${fmt(cx)} ${fmt(cy)}h0.01`, cx, cy };
  return { d: `M${fmt(a[0])} ${fmt(a[1])} L${fmt(b[0])} ${fmt(b[1])}`, cx, cy };
}

/** Perpendicular tick segment across the single stopping line at station `stIdx`. */
function tickPathD(m: DiagramModel, stIdx: number, drawn: ReadonlySet<string>): string {
  const st = m.stations[stIdx]!;
  for (const line of m.lines) {
    if (!drawn.has(line.id)) continue;
    const stop = line.stops.find((x) => x.station === stIdx);
    if (!stop) continue;
    const segs = buildOffsetSegments(m, line, drawn, false);
    for (const seg of segs) {
      if (stop.s >= seg.s0 - 0.1 && stop.s <= seg.s1 + 0.1) {
        const t = (stop.s - seg.s0) / Math.max(1e-4, seg.s1 - seg.s0);
        const px = seg.start[0] + (seg.end[0] - seg.start[0]) * t;
        const py = seg.start[1] + (seg.end[1] - seg.start[1]) * t;
        // Short tick extending 5 user units to the side opposite the name side (or right normal).
        const nx = -seg.uy;
        const ny = seg.ux;
        const sideVec: Record<string, [number, number]> = {
          N: [0, -1], NE: [0.7, -0.7], E: [1, 0], SE: [0.7, 0.7],
          S: [0, 1], SW: [-0.7, 0.7], W: [-1, 0], NW: [-0.7, -0.7],
        };
        const sv = sideVec[st.side] ?? [nx, ny];
        const sign = sv[0] * nx + sv[1] * ny >= 0 ? 1 : -1;
        const len = st.system === "caltrain" ? 6 : 5;
        return `M${fmt(px)} ${fmt(py)} L${fmt(px + nx * sign * len)} ${fmt(py + ny * sign * len)}`;
      }
    }
  }
  return `M${fmt(st.x)} ${fmt(st.y)} L${fmt(st.x + 5)} ${fmt(st.y)}`;
}

/** Picks a clean readable angle (-90 < deg <= 90) along a segment so text is never upside down. */
function readableAngle(dx: number, dy: number): number {
  let deg = (Math.atan2(dy, dx) * 180) / Math.PI;
  if (deg > 90) deg -= 180;
  if (deg <= -90) deg += 180;
  // Snap to exact 0, ±45, -90 for crisp SVG rendering.
  return Math.round(deg);
}

interface InlineLabel {
  key: string;
  x: number;
  y: number;
  deg: number;
  system: SystemId;
  lines: DiagramLine[];
  /** True for trunk labels (network non-solo only, no colour swatches). */
  trunk: boolean;
  /** True for bundle labels (hidden when trunk replaces the bundle). */
  inBundle: boolean;
  /** True for compact ferry route labels hidden at Whole network (non-solo) to avoid Bay hub crowding. */
  ferrySolo?: boolean;
}

/** Perpendicular distance from point `p` to segment `[a, b]`. */
function pointToSegmentDist(p: [number, number], a: [number, number], b: [number, number]): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-6) return Math.hypot(p[0] - a[0], p[1] - a[1]);
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / lenSq));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

/** Finds the segment of a polyline nearest to `target` (or longest if `target` is omitted). */
function segmentForAnchor(
  points: [number, number][],
  target?: [number, number],
): { mx: number; my: number; dx: number; dy: number; len: number } | null {
  if (!target) return longestStraight(points);
  let best: { mx: number; my: number; dx: number; dy: number; len: number } | null = null;
  let bestDist = Infinity;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!;
    const b = points[i]!;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 1e-3) continue;
    const d = pointToSegmentDist(target, a, b);
    if (d < bestDist) {
      bestDist = d;
      best = { mx: (a[0] + b[0]) / 2, my: (a[1] + b[1]) / 2, dx: b[0] - a[0], dy: b[1] - a[1], len };
    }
  }
  return best;
}

/** Finds the longest straight segment on a polyline (excluding tiny stubs) and returns its midpoint, direction, and length. */
function longestStraight(pts: [number, number][]): { mx: number; my: number; dx: number; dy: number; len: number } | null {
  let best: { mx: number; my: number; dx: number; dy: number; len: number } | null = null;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]!;
    const b = pts[i]!;
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = Math.hypot(dx, dy);
    if (!best || len > best.len) {
      best = { mx: (a[0] + b[0]) / 2, my: (a[1] + b[1]) / 2, dx, dy, len };
    }
  }
  return best;
}

/** Places inline line names along every drawn line (at least once per line) and along every active trunk. */
function buildInlineLabels(m: DiagramModel, drawn: ReadonlySet<string>): InlineLabel[] {
  const out: InlineLabel[] = [];
  const lineById = new Map(m.lines.map((l) => [l.id, l]));
  const labeledLines = new Set<string>();

  // 1. Standalone runs of every drawn line (prefer explicit layout `labels` anchor, else longest non-trunk straight run).
  for (const line of m.lines) {
    if (!drawn.has(line.id)) continue;
    const segs = buildOffsetSegments(m, line, drawn, false);
    const soloSegs = segs.filter((seg) => !seg.inTrunk);
    const candidateSegs = soloSegs.length ? soloSegs : segs;
    if (!candidateSegs.length) continue;

    // Pick longest segment in candidateSegs (or closest segment to explicit `line.labels[0]`).
    let picked = candidateSegs[0]!;
    let bestLen = -1;
    let mx = 0;
    let my = 0;
    if (line.labels?.length) {
      const target = line.labels[0]!;
      let bestDist = Infinity;
      for (const seg of segs) {
        const d = pointToSegmentDist(target, seg.start, seg.end);
        if (d < bestDist) {
          bestDist = d;
          picked = seg;
        }
      }
      mx = target[0];
      my = target[1];
    } else {
      for (const seg of candidateSegs) {
        const len = Math.hypot(seg.end[0] - seg.start[0], seg.end[1] - seg.start[1]);
        if (len > bestLen) {
          bestLen = len;
          picked = seg;
        }
      }
      mx = (picked.start[0] + picked.end[0]) / 2;
      my = (picked.start[1] + picked.end[1]) / 2;
    }

    const dx = picked.end[0] - picked.start[0];
    const dy = picked.end[1] - picked.start[1];
    const len = Math.max(1e-4, Math.hypot(dx, dy));
    // Nudge off the stroke along one normal so text never sits on top of the stroke.
    const deg = readableAngle(dx, dy);
    const rad = (deg * Math.PI) / 180;
    const nx = Math.sin(rad);
    const ny = -Math.cos(rad);
    const offset = line.labels?.length ? 0 : line.system === "caltrain" ? 11 : line.system === "ferry" ? 8 : 10;
    const ox = mx + nx * offset;
    const oy = my + ny * offset;

    // Skip auto-placing a solo label on a line that ONLY runs inside a bundle (step 2 labels it cleanly on the bundle)
    // unless the layout explicitly gave it a label anchor.
    if (soloSegs.length > 0 || line.labels?.length) {
      if (len > 12 || line.labels?.length) {
        const ferryCompact = line.system === "ferry" && line.id !== "ferry:ssf" && line.id !== "ferry:oas";
        out.push({
          key: `line:${line.id}`,
          x: ox,
          y: oy,
          deg,
          system: line.system,
          lines: [line],
          trunk: false,
          inBundle: picked.inTrunk,
          ferrySolo: ferryCompact,
        });
        labeledLines.add(line.id);
      }
    }
  }

  // 2. Bundle labels: trunk labels at Whole network (only where layout sets `label`, or on non-ferry corridors >= 96u)
  //    and bundle labels for any line with no standalone stretch (e.g. BART Red/Yellow/Green on bundles).
  for (let bi = 0; bi < m.bundles.length; bi++) {
    const b = m.bundles[bi]!;
    const active = b.lines.filter((id) => drawn.has(id)).map((id) => lineById.get(id)!).filter(Boolean);
    if (active.length < 2) continue;
    const sys = active[0]!.system;
    const seg = segmentForAnchor(b.points, b.label);
    const longest = longestStraight(b.points);
    if (!seg || !longest) continue;

    const anchor = b.label ?? [seg.mx, seg.my];
    const deg = readableAngle(seg.dx, seg.dy);
    const rad = (deg * Math.PI) / 180;
    const nx = Math.sin(rad);
    const ny = -Math.cos(rad);
    const halfBundle = ((active.length - 1) / 2) * LANE_GAP;

    if (b.label || (sys !== "ferry" && longest.len >= 96)) {
      out.push({
        key: `trunk:${bi}`,
        x: b.label ? anchor[0] : anchor[0] + nx * 13,
        y: b.label ? anchor[1] : anchor[1] + ny * 13,
        deg,
        system: sys,
        lines: active,
        trunk: true,
        inBundle: false,
      });
    }

    const needsLabel = active.some((l) => !labeledLines.has(l.id));
    if (needsLabel) {
      out.push({
        key: `bundle:${bi}`,
        x: b.label ? anchor[0] : anchor[0] + nx * (halfBundle + 11),
        y: b.label ? anchor[1] : anchor[1] + ny * (halfBundle + 11),
        deg,
        system: sys,
        lines: active,
        trunk: false,
        inBundle: true,
      });
      for (const l of active) labeledLines.add(l.id);
    }
  }

  return out;
}

/** Measures inline 11px Archivo label width conservatively so system words, swatches and line names never touch. */
function measureInlinePx(text: string, bold: boolean): number {
  let ems = 0;
  for (const ch of text) {
    if (ch === " ") ems += 0.3;
    else if ("ilI1tfrj.,'".includes(ch)) ems += 0.36;
    else if ("MWmw@&".includes(ch)) ems += 0.86;
    else if (ch >= "A" && ch <= "Z") ems += 0.72;
    else ems += 0.58;
  }
  return ems * 11 * (bold ? 1.12 : 1.0);
}

/** Renders an inline line/bundle label centered around (0, 0) in 1:1 Lines-size coordinates. */
function renderInlineLabelContent(lbl: InlineLabel) {
  const sys = systemWord(lbl.system);
  type Part =
    | { kind: "sys"; text: string; w: number }
    | { kind: "swatch"; color: string; w: number }
    | { kind: "line"; id: string; text: string; w: number };
  const parts: Part[] = [];
  if (sys && (lbl.system !== "caltrain" || lbl.lines.length === 1)) {
    parts.push({ kind: "sys", text: sys, w: measureInlinePx(sys, true) + 6 });
  }
  // At Whole network, a ferry trunk carries just the concise "Ferry" word so Bay water stays calm.
  if (lbl.system !== "caltrain" && !(lbl.system === "ferry" && lbl.trunk)) {
    for (const line of lbl.lines) {
      if (!lbl.trunk) {
        parts.push({ kind: "swatch", color: lineStrokeColor(line), w: 12 });
      }
      const short = lineShort(line);
      parts.push({ kind: "line", id: line.id, text: short, w: measureInlinePx(short, false) + 6 });
    }
  }
  const totalW = parts.reduce((acc, p) => acc + p.w, 0);
  let cursor = -totalW / 2;

  return (
    <g
      key={lbl.key}
      transform={`translate(${fmt(lbl.x)} ${fmt(lbl.y)}) rotate(${lbl.deg})`}
      className={cx(lbl.trunk && s.trunkLabel, lbl.inBundle && s.bundleLabel, lbl.ferrySolo && s.ferrySolo)}
      data-line-name={lbl.lines.length === 1 ? lbl.lines[0]!.id : undefined}
    >
      <g className={s.scaled}>
        {parts.map((p, idx) => {
          const x = cursor;
          cursor += p.w;
          if (p.kind === "sys") {
            return (
              <text key={idx} className={cx(s.lineWord, s.lineSys)} x={fmt(x)} y={0}>
                {p.text}
              </text>
            );
          }
          if (p.kind === "swatch") {
            return (
              <rect
                key={idx}
                className={s.swatch}
                x={fmt(x)}
                y={-3}
                width={9}
                height={6}
                rx={1.5}
                style={{ fill: p.color }}
              />
            );
          }
          return (
            <text
              key={idx}
              className={s.lineWord}
              data-line-name={lbl.lines.length > 1 ? p.id : undefined}
              x={fmt(x)}
              y={0}
            >
              {p.text}
            </text>
          );
        })}
      </g>
    </g>
  );
}

/** Computes end chips at termini of non-Caltrain rail lines (not on Caltrain-headed joins), anchored relative to the station name so scaling keeps them attached cleanly at both Lines and Every stop. */
function buildEndChips(
  m: DiagramModel,
  drawn: ReadonlySet<string>,
  placedNames: PlacedName[],
): { key: string; line: DiagramLine; ax: number; ay: number; dx: number; dy: number; w: number }[] {
  const nameById = new Map(placedNames.map((n) => [n.id, n]));
  const chipsByPrimary = new Map<string, DiagramLine[]>();

  for (const line of m.lines) {
    if (!drawn.has(line.id) || line.system === "caltrain" || line.system === "ferry") continue;
    if (line.stops.length < 2) continue;
    for (const endIdx of [line.stops[0]!.station, line.stops[line.stops.length - 1]!.station]) {
      const st = m.stations[endIdx]!;
      // Resolve join primary; skip Caltrain-headed joins (board 23 caption 10).
      let primaryId = st.id;
      if (st.join !== undefined) {
        const group = m.joins[st.join]!.map((idx) => m.stations[idx]!).filter((x) => x.lines.some((lid) => drawn.has(lid)));
        if (group.length >= 2) {
          if (group[0]!.system === "caltrain") continue;
          primaryId = group[0]!.id;
        }
      }
      let list = chipsByPrimary.get(primaryId);
      if (!list) {
        list = [];
        chipsByPrimary.set(primaryId, list);
      }
      if (!list.some((x) => x.id === line.id)) list.push(line);
    }
  }

  const out: { key: string; line: DiagramLine; ax: number; ay: number; dx: number; dy: number; w: number }[] = [];
  for (const [primaryId, lines] of chipsByPrimary) {
    const nm = nameById.get(primaryId);
    if (!nm) continue;
    // Offset in 1:1 Lines-size pixels inside the `.scaled` group, so at Every stop (scale 0.5) the chip stays right beside the name instead of drifting onto the next station!
    const above = nm.side === "N" || nm.side === "NE" || nm.side === "NW";
    const mid = nm.side === "E" || nm.side === "W";
    const lineH = 15;
    const dy = above
      ? -(nm.lines.length * lineH + 8)
      : mid
        ? (nm.lines.length * lineH) / 2 + 10
        : nm.lines.length * lineH + 10;
    const widths = lines.map((l) => Math.max(26, lineShort(l).length * 6.5 + 18));
    const totalW = widths.reduce((a, b) => a + b, 0) + (lines.length - 1) * 4;
    let startDx = 0;
    if (nm.textAnchor === "middle") startDx = -totalW / 2;
    else if (nm.textAnchor === "end") startDx = -totalW;
    let cursor = startDx;
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i]!;
      const w = widths[i]!;
      out.push({ key: `${primaryId}:${l.id}`, line: l, ax: nm.x, ay: nm.y, dx: cursor + w / 2, dy, w });
      cursor += w + 4;
    }
  }
  return out;
}

/** Computes tick-run counts ("11 stops") beside contiguous runs of Muni/VTA tick stops (shown at Lines size only). */
function buildTickCounts(
  m: DiagramModel,
  drawn: ReadonlySet<string>,
  tickIds: ReadonlySet<string>,
): { key: string; x: number; y: number; text: string; anchor: "start" | "middle" | "end" }[] {
  const out: { key: string; x: number; y: number; text: string; anchor: "start" | "middle" | "end" }[] = [];
  const counted = new Set<string>();

  for (const line of m.lines) {
    if (!drawn.has(line.id) || (line.system !== "muni" && line.system !== "vta")) continue;
    let run: number[] = [];
    const flush = () => {
      if (run.length >= 3) {
        const midIdx = run[Math.floor(run.length / 2)]!;
        const st = m.stations[midIdx]!;
        const runKey = `${line.id}:${run[0]}-${run[run.length - 1]}`;
        // Deduplicate runs shared across lines in a bundle by checking if the middle stop was already counted.
        if (!counted.has(st.id)) {
          counted.add(st.id);
          const anchor: "start" | "middle" | "end" = st.side.includes("W")
            ? "end"
            : st.side.includes("E")
              ? "start"
              : "middle";
          const offX = st.side.includes("W") ? -11 : st.side.includes("E") ? 11 : 0;
          const offY = st.side.includes("N") ? -12 : st.side.includes("S") ? 12 : 0;
          out.push({ key: runKey, x: st.x + offX, y: st.y + offY, text: `${run.length} stops`, anchor });
        }
      }
      run = [];
    };

    for (const stop of line.stops) {
      const st = m.stations[stop.station]!;
      if (tickIds.has(st.id)) run.push(stop.station);
      else flush();
    }
    flush();
  }
  return out;
}

export function Diagram({ model, drawn, size = "lines", children, className }: DiagramProps) {
  const activeDrawn = drawn ?? defaultDrawn(model);
  const solo = soloSystem(model, activeDrawn);
  const drawnLines = model.lines
    .filter((l) => activeDrawn.has(l.id))
    .sort((a, b) => SYSTEM_Z[a.system] - SYSTEM_Z[b.system]);

  const servedByDrawn = new Set<number>();
  for (const l of drawnLines) for (const st of l.stops) servedByDrawn.add(st.station);

  // Build line runs once per drawn line.
  const lineRuns = drawnLines.map((line) => ({
    line,
    runs: buildLineRuns(model, line, activeDrawn),
  }));

  // Active trunks (bundles with >= 2 drawn lines).
  const trunks = model.bundles
    .map((b, index) => {
      const active = b.lines.filter((id) => activeDrawn.has(id));
      if (active.length < 2) return null;
      const first = model.lines.find((l) => l.id === active[0]);
      if (!first) return null;
      return { index, system: first.system, active, d: roundedPathD(b.points) };
    })
    .filter((t): t is NonNullable<typeof t> => t !== null);

  // Active ties.
  const activeTies = model.ties
    .map((tie, idx) => {
      const aIdx = drawnMemberOf(model, tie.stations[0], servedByDrawn);
      const bIdx = drawnMemberOf(model, tie.stations[1], servedByDrawn);
      if (aIdx === null || bIdx === null) return null;
      const a = model.stations[aIdx]!;
      const b = model.stations[bIdx]!;
      const pts: [number, number][] = [[a.x, a.y], ...tie.via, [b.x, b.y]];
      return { key: `${a.id}:${b.id}:${idx}`, aId: a.id, bId: b.id, d: roundedPathD(pts, 6) };
    })
    .filter((t): t is NonNullable<typeof t> => t !== null);

  // Placed names (one per drawn station or drawn join).
  const placedNames = placeNames(model, activeDrawn);
  const nameMetaById = new Map(placedNames.map((n) => [n.id, n]));

  // Build stop marks: one mark per drawn join, or per standalone drawn station.
  const handled = new Set<number>();
  const tickIds = new Set<string>();
  const marks: {
    key: string;
    primaryId: string;
    system: SystemId;
    joinIds?: string;
    caltrainId?: string;
    big: boolean;
    isTick: boolean;
    laneD: string;
    trunkD: string;
    tickD: string;
    cx: number;
    cy: number;
    name: string;
    inBundle: boolean;
  }[] = [];

  for (let i = 0; i < model.stations.length; i++) {
    if (!servedByDrawn.has(i) || handled.has(i)) continue;
    const st = model.stations[i]!;
    let members = [i];
    if (st.join !== undefined) {
      const group = model.joins[st.join]!.filter((idx) => servedByDrawn.has(idx));
      if (group.length >= 2) members = group;
    }
    for (const idx of members) handled.add(idx);

    const primary = model.stations[members[0]!]!;
    const nm = nameMetaById.get(primary.id);
    const isJoin = members.length >= 2;
    const isTick = !isJoin && nm?.from === "stops";
    if (isTick) tickIds.add(primary.id);

    const lanePts: [number, number][] = [];
    const trunkPts: [number, number][] = [];
    for (const idx of members) {
      const lp = stationLanePoints(model, idx, activeDrawn, false);
      const tp = stationLanePoints(model, idx, activeDrawn, true);
      if (lp.length) lanePts.push(...lp);
      else lanePts.push([model.stations[idx]!.x, model.stations[idx]!.y]);
      if (tp.length) trunkPts.push(...tp);
      else trunkPts.push([model.stations[idx]!.x, model.stations[idx]!.y]);
    }
    const laneSpan = spanPathD(lanePts);
    const trunkSpan = spanPathD(trunkPts);
    const caltrainMember = members.map((idx) => model.stations[idx]!).find((x) => x.system === "caltrain");

    marks.push({
      key: primary.id,
      primaryId: primary.id,
      system: primary.system,
      joinIds: isJoin ? members.map((idx) => model.stations[idx]!.id).join(" ") : undefined,
      caltrainId: caltrainMember?.id,
      big: Boolean(nm?.big),
      isTick,
      laneD: laneSpan.d,
      trunkD: trunkSpan.d,
      tickD: isTick ? tickPathD(model, i, activeDrawn) : "",
      cx: laneSpan.cx,
      cy: laneSpan.cy,
      name: primary.name,
      inBundle: laneSpan.d !== trunkSpan.d,
    });
  }

  const inlineLabels = buildInlineLabels(model, activeDrawn);
  const endChips = buildEndChips(model, activeDrawn, placedNames);
  const tickCounts = buildTickCounts(model, activeDrawn, tickIds);

  return (
    <div
      className={cx(s.root, className)}
      data-diagram=""
      data-size={size}
      data-solo={solo ?? undefined}
    >
      <svg
        className={s.svg}
        viewBox={`0 0 ${model.width} ${model.height}`}
        role="img"
        aria-label="Diagram of Bay Area rail lines and ferries"
      >
        {/* 1. Water */}
        <g data-water="">
          {model.water.map((ring, idx) => (
            <path key={idx} className={s.water} d={roundedPathD(ring, 16, true)} />
          ))}
        </g>

        {/* 2. Ink casings under coloured strokes */}
        <g aria-hidden="true">
          {lineRuns.map(({ line, runs }) => {
            if (line.system === "caltrain" || line.system === "ferry") return null;
            return runs.map((run, rIdx) => (
              <path
                key={`c:${line.id}:${rIdx}`}
                className={s.casing}
                data-system={line.system}
                data-in-trunk={run.inTrunk ? "" : undefined}
                d={run.d}
              />
            ));
          })}
          {trunks.map((t) =>
            t.system === "ferry" ? null : (
              <path
                key={`tc:${t.index}`}
                className={cx(s.casing, s.trunkCasing)}
                data-system={t.system}
                d={t.d}
              />
            ),
          )}
        </g>

        {/* 3. Line strokes and trunks */}
        <g>
          {lineRuns.map(({ line, runs }) =>
            runs.map((run, rIdx) => (
              <path
                key={`l:${line.id}:${rIdx}`}
                className={cx(s.line, line.system === "ferry" && s.ferry)}
                data-line={line.id}
                data-system={line.system}
                data-in-trunk={run.inTrunk ? "" : undefined}
                d={run.d}
                style={{ stroke: lineStrokeColor(line) }}
              />
            )),
          )}
          {/* Regional rail hollow core */}
          {lineRuns.map(({ line, runs }) =>
            line.system !== "rail"
              ? null
              : runs.map((run, rIdx) => (
                  <path
                    key={`r:${line.id}:${rIdx}`}
                    className={s.railCore}
                    data-in-trunk={run.inTrunk ? "" : undefined}
                    d={run.d}
                  />
                )),
          )}
          {/* Whole-network trunks */}
          {trunks.map((t) => (
            <path
              key={`t:${t.index}`}
              className={s.trunk}
              data-trunk={t.system}
              data-lines={t.active.join(" ")}
              d={t.d}
              style={{ stroke: `var(--ct-system-${t.system})` }}
            />
          ))}
        </g>

        {/* 4. Ties (short hollow links between connecting stations >= 250 m apart) */}
        <g>
          {activeTies.map((tie) => (
            <g key={tie.key} data-tie={`${tie.aId} ${tie.bId}`}>
              <path className={s.tieOut} d={tie.d} />
              <path className={s.tieIn} d={tie.d} />
            </g>
          ))}
        </g>

        {/* 5. Station marks (Caltrain stops and joins are real links to their Area with 44px targets) */}
        <g>
          {marks.map((mk) => {
            const outClass = cx(
              s.stopOut,
              mk.big && s.stopBigOut,
              mk.caltrainId && s.stopCaltrainOut,
            );
            const inClass = cx(
              s.stopIn,
              mk.big && s.stopBigIn,
              mk.caltrainId && s.stopCaltrainIn,
            );

            const shape = mk.isTick ? (
              <>
                <path className={s.tick} d={mk.tickD} />
                <path className={cx(outClass, s.tickDotOut)} d={mk.laneD} />
                <path className={cx(inClass, s.tickDotIn)} d={mk.laneD} />
              </>
            ) : mk.inBundle ? (
              <>
                <path className={cx(outClass, s.bundleMark)} d={mk.laneD} />
                <path className={cx(inClass, s.bundleMark)} d={mk.laneD} />
                <path className={cx(outClass, s.trunkMark)} d={mk.trunkD} />
                <path className={cx(inClass, s.trunkMark)} d={mk.trunkD} />
              </>
            ) : (
              <>
                <path className={outClass} d={mk.laneD} />
                <path className={inClass} d={mk.laneD} />
              </>
            );

            if (mk.caltrainId) {
              return (
                <a
                  key={mk.key}
                  href={shortcutPath("area", mk.caltrainId)}
                  className={s.stopLink}
                  aria-label={mk.name}
                  data-station={mk.primaryId}
                  data-system={mk.system}
                  data-join={mk.joinIds}
                  data-tick={mk.isTick ? "" : undefined}
                >
                  <rect
                    className={s.hit}
                    x={fmt(mk.cx - 22)}
                    y={fmt(mk.cy - 22)}
                    width={44}
                    height={44}
                  />
                  <circle className={s.focusRing} cx={fmt(mk.cx)} cy={fmt(mk.cy)} r={10} />
                  {shape}
                </a>
              );
            }

            return (
              <g
                key={mk.key}
                data-station={mk.primaryId}
                data-system={mk.system}
                data-join={mk.joinIds}
                data-tick={mk.isTick ? "" : undefined}
              >
                {shape}
              </g>
            );
          })}
        </g>

        {/* 6. Inline line names and trunk names */}
        <g>{inlineLabels.map(renderInlineLabelContent)}</g>

        {/* 7. Tick counts ("22 stops") at Lines size */}
        <g>
          {tickCounts.map((c) => (
            <g key={c.key} transform={`translate(${fmt(c.x)} ${fmt(c.y)})`} data-count="">
              <g className={s.scaled}>
                <text className={s.count} x={0} y={0} textAnchor={c.anchor}>
                  {c.text}
                </text>
              </g>
            </g>
          ))}
        </g>

        {/* 8. Station names and end chips */}
        <g>
          {placedNames.map((n) => {
            const isUp = n.side === "N" || n.side === "NE" || n.side === "NW";
            const isMid = n.side === "E" || n.side === "W";
            return (
              <text
                key={n.id}
                className={cx(s.name, n.big && s.nameBig)}
                data-name-of={n.id}
                data-from={n.from}
                data-side={n.side}
                x={fmt(n.x)}
                y={fmt(n.y)}
                textAnchor={n.textAnchor}
              >
                {n.lines.length === 1
                  ? n.lines[0]
                  : n.lines.map((line, idx) => {
                      let dy = "0";
                      if (idx === 0) {
                        if (isUp) dy = `${-(n.lines.length - 1) * 1.15}em`;
                        else if (isMid) dy = `${-((n.lines.length - 1) * 1.15) / 2}em`;
                      } else {
                        dy = "1.15em";
                      }
                      return (
                        <tspan key={idx} x={fmt(n.x)} dy={dy}>
                          {line}
                        </tspan>
                      );
                    })}
              </text>
            );
          })}

          {endChips.map((chip) => {
            const short = lineShort(chip.line);
            const w = chip.w;
            return (
              <g
                key={chip.key}
                className={s.endChip}
                data-end={chip.line.id}
                transform={`translate(${fmt(chip.ax)} ${fmt(chip.ay)})`}
              >
                <g className={s.scaled}>
                  <g transform={`translate(${fmt(chip.dx)} ${fmt(chip.dy)})`}>
                    <rect className={s.endBox} x={fmt(-w / 2)} y={-7.5} width={fmt(w)} height={15} rx={7.5} />
                    <circle
                      className={s.endDot}
                      cx={fmt(-w / 2 + 8)}
                      cy={0}
                      r={3.5}
                      style={{ fill: lineStrokeColor(chip.line) }}
                    />
                    <text className={s.endText} x={fmt(-w / 2 + 15)} y={0}>
                      {short}
                    </text>
                  </g>
                </g>
              </g>
            );
          })}
        </g>
      </svg>
      {children}
    </div>
  );
}
