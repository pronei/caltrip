// The Lines schematic diagram (WP30): one server-renderable SVG drawn from DiagramModel for any set of drawn lines,
// scaled to its three sizes (network, lines, stops) in CSS.
// It rides in the Lines view's lazy chunk (./live.tsx), so it imports nothing of the map's core at run time: the three
// helpers it needs from there are restated below, each held equal to its original by Diagram.test.tsx (./lines.tsx
// says why).
import type { SystemId } from "@caltrip/data/network";
import type { ReactNode } from "react";
import { placeLabels, type PlacedLabel } from "./labels";
import { lineShort } from "./lineName";
import { buildMarks, type Mark } from "./marks";
import {
  buildLineRuns,
  defaultDrawn,
  roundedPathD,
  SIZES,
  soloSystem,
  stationXY,
  type DiagramLine,
  type DiagramModel,
  type DiagramSize,
  type MarkGeometry,
} from "./model";
import { drawnMemberOf, placeNames } from "./names";
import s from "./Diagram.module.css";

export type DiagramProps = {
  model: DiagramModel;
  /** Line ids drawn. Defaults to the usual four systems (`defaultDrawn(model)`). */
  drawn?: ReadonlySet<string>;
  /** Defaults to `"lines"`. */
  size?: DiagramSize;
  /**
   * Lines switched off a moment ago (WP32, ./live.tsx): their runs as they were drawn with `drawn` then, over the rest,
   * leaving in one Depart (fade and thin) once `going` is set, a frame after they were painted whole. Everything else
   * is drawn for the new set at once.
   */
  leaving?: { lines: ReadonlySet<string>; drawn: ReadonlySet<string>; going?: boolean } | null;
  /** The line chosen in the strip (WP31): its casing is 1px heavier on each side, with a Roll. */
  chosen?: string | null;
  /** The station picked (`?stop=`, WP31): its mark is turned over (ink ground) and its name shows at every size. */
  pickedStop?: string | null;
  /** The station whose row in the strip has focus: its mark is ringed in the link colour. */
  ringedStop?: string | null;
  /** Drawn over the svg in the same box: the trains' layer (./Trains.tsx). */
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
  sacrt: 3,
};


/** ../../map/format › cx. */
const cx = (...names: (string | false | null | undefined)[]) => names.filter(Boolean).join(" ");
/** ../camera › shortcutPath("area", id): a Caltrain station's Area. */
export const areaPath = (id: string) => `/map/${id}/`;
/** ../network › swatchColor: the agency's own colour, or its system's token where it publishes none. */
export const swatchColor = (system: SystemId, color: string) => color || `var(--ct-system-${system})`;

function fmt(n: number): string {
  return String(Math.round(n * 100) / 100);
}

/** Stroke colour for a drawn line: Caltrain is `--ct-ink`; others use their own colour or system token. */
function lineStrokeColor(line: Pick<DiagramLine, "system" | "color">): string {
  if (line.system === "caltrain") return "var(--ct-ink)";
  return swatchColor(line.system, line.color);
}

/** A mark's path: a dot, or a bar from one end to the other. */
function markD(g: MarkGeometry): string {
  if (Math.hypot(g.b[0] - g.a[0], g.b[1] - g.a[1]) < 0.2) return `M${fmt(g.cx)} ${fmt(g.cy)}h0.01`;
  return `M${fmt(g.a[0])} ${fmt(g.a[1])} L${fmt(g.b[0])} ${fmt(g.b[1])}`;
}

/** The sizes a word shows at, as `data-at` (CSS hides it at the others). */
function atAttr(at: readonly DiagramSize[]): string {
  return SIZES.filter((size) => at.includes(size)).join(" ");
}

function LineLabel({ label, lineById }: { label: PlacedLabel; lineById: Map<string, DiagramLine> }) {
  const one = label.lines.length === 1;
  return (
    <g
      transform={`translate(${fmt(label.x)} ${fmt(label.y)}) rotate(${label.deg}) translate(0 ${fmt(label.shift)})`}
      data-label={label.key}
      data-at={atAttr(label.at)}
      data-line-name={one ? label.lines[0] : undefined}
    >
      <g className={s.scaled}>
        <g transform={`translate(${fmt(-label.width / 2)} ${fmt(label.gap)})`}>
          {label.parts.map((p, idx) => {
            if (p.kind === "sys") {
              return (
                <text key={idx} className={cx(s.lineWord, s.lineSys)} x={fmt(p.x)} y={0}>
                  {p.text}
                </text>
              );
            }
            if (p.kind === "swatch") {
              const line = lineById.get(p.line);
              return (
                <rect
                  key={idx}
                  className={s.swatch}
                  x={fmt(p.x)}
                  y={-3}
                  width={9}
                  height={6}
                  rx={1.5}
                  style={line ? { fill: lineStrokeColor(line) } : undefined}
                />
              );
            }
            return (
              <text key={idx} className={s.lineWord} data-line-name={one ? undefined : p.line} x={fmt(p.x)} y={0}>
                {p.text}
              </text>
            );
          })}
        </g>
      </g>
    </g>
  );
}

/** A mark's 44px target, one rect for each size, shown only at its own (marks.ts › Mark.hit). */
function Hits({ mk }: { mk: Mark }) {
  return (
    <>
      {SIZES.map((sz) => {
        const r = mk.hit[sz];
        // No class: the styles select data-hit, so 700 rects carry no class names in the page (Diagram.module.css).
        return <rect key={sz} data-hit={sz} x={fmt(r.x)} y={fmt(r.y)} width={fmt(r.width)} height={fmt(r.height)} />;
      })}
    </>
  );
}

function MarkShape({ mk }: { mk: Mark }) {
  const outClass = cx(s.stopOut, mk.big && s.stopBigOut, mk.caltrainId && s.stopCaltrainOut);
  const inClass = cx(s.stopIn, mk.big && s.stopBigIn, mk.caltrainId && s.stopCaltrainIn);
  const laneD = markD(mk.lane);
  if (mk.isTick && mk.tick) {
    const [a, b] = mk.tick;
    return (
      <>
        <path className={s.tick} d={`M${fmt(a[0])} ${fmt(a[1])} L${fmt(b[0])} ${fmt(b[1])}`} />
        <path className={cx(outClass, s.tickDotOut)} d={laneD} />
        <path className={cx(inClass, s.tickDotIn)} d={laneD} />
      </>
    );
  }
  if (mk.inBundle) {
    const trunkD = markD(mk.trunk);
    return (
      <>
        <path className={cx(outClass, s.bundleMark)} d={laneD} />
        <path className={cx(inClass, s.bundleMark)} d={laneD} />
        <path className={cx(outClass, s.trunkMark)} d={trunkD} />
        <path className={cx(inClass, s.trunkMark)} d={trunkD} />
      </>
    );
  }
  return (
    <>
      <path className={outClass} d={laneD} />
      <path className={inClass} d={laneD} />
    </>
  );
}

export function Diagram({ model, drawn, size = "lines", leaving, chosen, pickedStop, ringedStop, children, className }: DiagramProps) {
  const activeDrawn = drawn ?? defaultDrawn(model);
  const solo = soloSystem(model, activeDrawn);
  const lineById = new Map(model.lines.map((l) => [l.id, l]));
  const drawnLines = model.lines
    .filter((l) => activeDrawn.has(l.id))
    .sort((a, b) => SYSTEM_Z[a.system] - SYSTEM_Z[b.system]);

  const servedByDrawn = new Set<number>();
  for (const l of drawnLines) for (const st of l.stops) servedByDrawn.add(st.station);

  const lineRuns = drawnLines.map((line) => ({ line, runs: buildLineRuns(model, line, activeDrawn) }));
  const departing = leaving
    ? model.lines
        .filter((l) => leaving.lines.has(l.id) && !activeDrawn.has(l.id))
        .sort((a, b) => SYSTEM_Z[a.system] - SYSTEM_Z[b.system])
        .map((line) => ({ line, runs: buildLineRuns(model, line, leaving.drawn) }))
    : [];

  // Trunks: bundles with two or more drawn lines (drawn at Whole network unless one system is on alone).
  const trunks = model.bundles
    .map((b, index) => {
      const active = b.lines.filter((id) => activeDrawn.has(id));
      if (active.length < 2) return null;
      const first = lineById.get(active[0]!);
      if (!first) return null;
      return { index, system: first.system, active, d: roundedPathD(b.points) };
    })
    .filter((t): t is NonNullable<typeof t> => t !== null);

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

  const placedNames = placeNames(model, activeDrawn);
  const marks = buildMarks(model, activeDrawn, placedNames);
  const placement = placeLabels(model, activeDrawn, placedNames, marks);
  // Every drawn member of a mark answers to the name it writes: a picked station shows that name at every size.
  const named = new Map<string, string>();
  for (const mk of marks) for (const i of mk.members) named.set(model.stations[i]!.id, mk.primaryId);
  const ringedXY = ringedStop && named.has(ringedStop) ? stationXY(model, named.get(ringedStop)!) : null;

  return (
    <div className={cx(s.root, className)} data-diagram="" data-size={size} data-solo={solo ?? undefined}>
      {/* A named group, not an image: Caltrain's stops inside it are links. Everything else is hidden from assistive
          technology; the page lists every line in words after the drawing. */}
      <svg
        className={s.svg}
        viewBox={`0 0 ${model.width} ${model.height}`}
        role="group"
        aria-label="Diagram of Bay Area rail lines and ferries"
      >
        {/* 1. Water */}
        <g data-water="" aria-hidden="true">
          {model.water.map((ring, idx) => (
            <path key={idx} className={s.water} d={roundedPathD(ring, 16, true)} />
          ))}
        </g>

        {/* 1b. The chosen line's heavier casing, under everything of the lines (WP31). */}
        <g aria-hidden="true">
          {lineRuns.map(({ line, runs }) =>
            line.id !== chosen
              ? null
              : runs.map((run, rIdx) => (
                  <path key={`h:${rIdx}`} className={cx(s.chosen, "ct-fade")} data-chosen={line.id} data-system={line.system} data-in-trunk={run.inTrunk ? "" : undefined} d={run.d} />
                )),
          )}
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
              <path key={`tc:${t.index}`} className={cx(s.casing, s.trunkCasing)} data-system={t.system} d={t.d} />
            ),
          )}
        </g>

        {/* 3. Line strokes and trunks */}
        <g aria-hidden="true">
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

        {/* 3b. Lines switched off a moment ago, leaving: casing, stroke and rail core as they were, in one Depart. */}
        {departing.length ? (
          <g aria-hidden="true" data-departing="" data-going={leaving?.going ? "" : undefined}>
            {departing.map(({ line, runs }) =>
              runs.map((run, rIdx) => (
                <g key={`d:${line.id}:${rIdx}`} data-leaving={line.id} data-in-trunk={run.inTrunk ? "" : undefined}>
                  {line.system === "caltrain" || line.system === "ferry" ? null : <path className={cx(s.casing, s.leaving)} data-system={line.system} d={run.d} />}
                  <path className={cx(s.line, line.system === "ferry" && s.ferry, s.leaving)} data-system={line.system} d={run.d} style={{ stroke: lineStrokeColor(line) }} />
                  {line.system === "rail" ? <path className={cx(s.railCore, s.leaving)} d={run.d} /> : null}
                </g>
              )),
            )}
          </g>
        ) : null}

        {/* 4. Ties (short hollow links between connecting stations >= 250 m apart) */}
        <g aria-hidden="true">
          {activeTies.map((tie) => (
            <g key={tie.key} data-tie={`${tie.aId} ${tie.bId}`}>
              <path className={s.tieOut} d={tie.d} />
              <path className={s.tieIn} d={tie.d} />
            </g>
          ))}
        </g>

        {/* 5. Station marks: Caltrain's first, in the line's order, each a link to its Area with a 44px target at
            every size that stops halfway to the next Caltrain stop; then the rest, each with its own 44px target that
            stops halfway to any other mark, painted over those. */}
        <g>
          {marks.map((mk) => {
            const picked = pickedStop && mk.members.some((i) => model.stations[i]!.id === pickedStop) ? "" : undefined;
            if (mk.caltrainId) {
              return (
                <a
                  key={mk.key}
                  href={areaPath(mk.caltrainId)}
                  className={s.stopLink}
                  aria-label={model.stations[mk.primary]!.name}
                  data-station={mk.primaryId}
                  data-system={mk.system}
                  data-join={mk.joinIds}
                  data-tick={mk.isTick ? "" : undefined}
                  data-picked={picked}
                >
                  <Hits mk={mk} />
                  <MarkShape mk={mk} />
                </a>
              );
            }
            return (
              <g
                key={mk.key}
                aria-hidden="true"
                data-station={mk.primaryId}
                data-system={mk.system}
                data-join={mk.joinIds}
                data-tick={mk.isTick ? "" : undefined}
                data-picked={picked}
              >
                <Hits mk={mk} />
                <MarkShape mk={mk} />
              </g>
            );
          })}
          {/* The ring of a station whose row in the strip has focus (board 26, Focus ring). */}
          {ringedXY ? <circle className={s.ring} data-ring={ringedStop ?? ""} cx={fmt(ringedXY.x)} cy={fmt(ringedXY.y)} r={11} /> : null}
        </g>

        {/* 6. Line names, trunk names and bundle names, each where it is clear at the sizes it shows */}
        <g aria-hidden="true">
          {placement.labels.map((label) => (
            <LineLabel key={label.key} label={label} lineById={lineById} />
          ))}
        </g>

        {/* 7. Counts beside runs of street stops ("11 stops"), at Lines */}
        <g aria-hidden="true">
          {placement.counts.map((c) => (
            <g key={c.key} transform={`translate(${fmt(c.x)} ${fmt(c.y)})`} data-count="" data-at={atAttr(c.at)}>
              <g className={s.scaled}>
                <text className={s.count} x={0} y={0} textAnchor={c.anchor}>
                  {c.text}
                </text>
              </g>
            </g>
          ))}
        </g>

        {/* 8. Station names and end chips */}
        <g aria-hidden="true">
          {placedNames.map((n) => {
            const isUp = n.side === "N" || n.side === "NE" || n.side === "NW";
            const isMid = n.side === "E" || n.side === "W";
            return (
              <text
                key={n.id}
                className={cx(s.name, n.big && s.nameBig)}
                data-name-of={n.id}
                data-from={n.from}
                data-at={n.at ? atAttr(n.at) : undefined}
                data-picked={pickedStop && named.get(pickedStop) === n.id ? "" : undefined}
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

          {placement.ends.map((end) => {
            let cursor = end.dx;
            return (
              <g key={end.key} transform={`translate(${fmt(end.ax)} ${fmt(end.ay)})`} data-at={atAttr(end.at)}>
                <g className={s.scaled}>
                  {end.lines.map((line, i) => {
                    const w = end.widths[i]!;
                    const x0 = cursor;
                    cursor += w + 4;
                    return (
                      <g key={line.id} className={s.endChip} data-end={line.id} transform={`translate(${fmt(x0)} ${fmt(end.dy)})`}>
                        <rect className={s.endBox} x={0} y={-7.5} width={fmt(w)} height={15} rx={7.5} />
                        <circle className={s.endDot} cx={8} cy={0} r={3.5} style={{ fill: lineStrokeColor(line) }} />
                        <text className={s.endText} x={15} y={0}>
                          {lineShort(line)}
                        </text>
                      </g>
                    );
                  })}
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
