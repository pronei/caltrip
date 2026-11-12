import { Fragment } from "react";
import { TrainChip, type Service } from "@caltrip/ui";
import { LegendStub } from "./LegendStub";
import { TrackPillStub } from "./TrackPillStub";
import s from "./TimetableStub.module.css";
import { clockHHMM, clockMinutes } from "../lib/clock";

// Stub for @caltrip/ui Timetable (docs/kit.md › Trains and time).
export type TimetableRow = { train: string; service: Service; departs: string; arrives: string; track?: string; href?: string };
export type TimetableStubProps = { rows: TimetableRow[]; now: string; timeZone: string; from: string; to: string; showTracks?: boolean; className?: string };

const mins = (t: string) => { const [h, m] = t.split(":").map(Number); return h * 60 + m; };
const fmt = (t: string) => { const [h, m] = t.split(":").map(Number); return `${h % 12 || 12}:${String(m).padStart(2, "0")}`; };
const fmtM = (t: string) => `${fmt(t)} ${Number(t.slice(0, 2)) < 12 ? "AM" : "PM"}`;

export function TimetableStub({ rows, now, timeZone, from, to, showTracks = false, className }: TimetableStubProps) {
  const n = clockMinutes(now, timeZone);
  const nextIdx = rows.findIndex((r) => mins(r.departs) >= n);
  const cols = showTracks ? 5 : 4;
  return (
    <table className={[s.root, className].filter(Boolean).join(" ")}>
      <caption className={s.caption}>{from} to {to}, weekday</caption>
      <thead>
        <tr>
          <th scope="col">Train</th><th scope="col">Leaves</th><th scope="col">Arrives</th><th scope="col">Ride</th>
          {showTracks ? <th scope="col">Track</th> : null}
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => {
          const departed = mins(r.departs) < n;
          return (
            <Fragment key={r.train}>
              {i === nextIdx ? (
                <tr className={s.nowRow} aria-hidden="true"><td colSpan={cols}><span className={s.nowLine} /><span className={s.nowLabel}>{fmtM(clockHHMM(now, timeZone))} · now</span></td></tr>
              ) : null}
              <tr className={[departed ? s.departed : "", i === nextIdx ? s.next : ""].join(" ")} data-service={r.service}>
                <th scope="row">
                  {r.href ? <a href={r.href} className={s.chipLink}><TrainChip number={r.train} service={r.service} departed={departed} /></a> : <TrainChip number={r.train} service={r.service} departed={departed} />}
                  {i === nextIdx ? <span className="ct-sr">, next train</span> : null}
                </th>
                <td className={s.mono}>{fmt(r.departs)}</td>
                <td className={s.mono}>{fmt(r.arrives)}</td>
                <td className={s.mono}>{mins(r.arrives) - mins(r.departs)} min</td>
                {showTracks ? <td><TrackPillStub track={r.track} /></td> : null}
              </tr>
            </Fragment>
          );
        })}
      </tbody>
      <tfoot>
        <tr><td colSpan={cols}><LegendStub items={[{ swatch: "express", label: "Express" }, { swatch: "limited", label: "Limited" }, { swatch: "local", label: "Local" }, { swatch: "departed", label: "Departed" }]} /></td></tr>
      </tfoot>
    </table>
  );
}
