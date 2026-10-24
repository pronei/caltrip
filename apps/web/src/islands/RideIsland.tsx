import { useEffect, useRef, useState } from "react";
import { Button, ServiceBadge, type Service } from "@caltrip/ui";
import { DelayTagStub } from "../stubs/DelayTagStub";
import { IconStub } from "../stubs/IconStub";
import { TimeDisplayStub } from "../stubs/TimeDisplayStub";
import { ToggleStub } from "../stubs/ToggleStub";
import { TrackPillStub } from "../stubs/TrackPillStub";
import s from "./RideIsland.module.css";

/** Every station between the rider's origin and stop; `time` only where this train is scheduled to stop and the schedule says when. */
export type RideStation = { id: string; name: string; time?: string };
type Props = {
  train: string;
  service: Service;
  from: string;
  to: string;
  stations: RideStation[];
  /** Minutes since midnight, Pacific: the fixture clock. */
  nowMinutes: number;
  track?: string;
  delayMinutes?: number;
  /** False when the fixture only knows the end stops (stops between come from GTFS). */
  complete: boolean;
};

const mins = (t: string) => { const [h, m] = t.split(":").map(Number); return h * 60 + m; };
const hhmm = (n: number) => `${String(Math.floor(n / 60) % 24).padStart(2, "0")}:${String(Math.floor(n) % 60).padStart(2, "0")}`;
const clock12 = (n: number) => { const h = Math.floor(n / 60) % 24; return `${h % 12 || 12}:${String(Math.floor(n) % 60).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`; };
const STOP_H = 52, PASS_H = 26;

/** On board: the trip as a vertical route mark with the train gliding between schedule positions. */
export default function RideIsland(p: Props) {
  const timed = p.stations.map((x, i) => ({ i, name: x.name, t: x.time ? mins(x.time) : NaN })).filter((x) => !Number.isNaN(x.t));
  const first = timed[0], last = timed.at(-1)!;
  const [clock, setClock] = useState(p.nowMinutes);
  const [replaying, setReplaying] = useState(false);
  const [remind, setRemind] = useState(false);
  const [notice, setNotice] = useState<"remind" | "arrived" | null>(null);
  const reminded = useRef(false);

  // Fractional station index along the trip, interpolated on scheduled times (no dwell).
  let pos = 0;
  if (clock >= last.t) pos = last.i;
  else if (clock > first.t) {
    const k = timed.findIndex((x, j) => clock >= x.t && clock < timed[j + 1].t);
    pos = timed[k].i + ((clock - timed[k].t) / (timed[k + 1].t - timed[k].t)) * (timed[k + 1].i - timed[k].i);
  }
  const phase = clock < first.t ? "before" : clock >= last.t ? "arrived" : "riding";
  const next = timed.find((x) => x.i > pos) ?? last;
  const stopsAway = timed.filter((x) => x.i > pos).length;

  const offsets: number[] = [];
  const total = p.stations.reduce((y, x) => { const h = x.time ? STOP_H : PASS_H; offsets.push(y + h / 2); return y + h; }, 0);
  const lo = Math.floor(pos), hi = Math.min(Math.ceil(pos), offsets.length - 1);
  const markerY = offsets[lo] + (offsets[hi] - offsets[lo]) * (pos - lo);

  useEffect(() => {
    if (!replaying) return;
    const id = setInterval(() => setClock((c) => (c >= last.t + 1 ? c : c + 1)), 1000);
    return () => clearInterval(id);
  }, [replaying]);
  useEffect(() => {
    if (phase === "arrived" && replaying) { setNotice("arrived"); setReplaying(false); }
    const near = p.complete ? stopsAway === 2 : last.t - clock <= 5;
    if (remind && phase === "riding" && near && !reminded.current) { reminded.current = true; setNotice("remind"); }
  }, [clock, remind]);

  const startReplay = () => { reminded.current = false; setNotice(null); setClock(first.t - 2); setReplaying(true); };
  const yourTime = last.t + (p.delayMinutes ?? 0);
  const label = (n: number) => (n <= 0 ? "now" : `in ${Math.round(n)} min`);

  return (
    <div className={s.root}>
      <section className={`card ${s.panel}`} aria-labelledby="ride-title">
        <p className={s.train}>
          <ServiceBadge service={p.service} />
          <span className={s.mono}>Train {p.train}</span>
          <DelayTagStub minutes={p.delayMinutes} />
        </p>
        <h1 id="ride-title" className="ct-text-title">{p.from} <span aria-hidden="true">→</span><span className="ct-sr"> to </span> {p.to}</h1>

        <div className={s.next} aria-live="polite">
          {phase === "before" ? (
            <>
              <p className="ct-text-label">Boards at</p>
              <p className={s.big}>{first.name}</p>
              <p className={s.eta}><TimeDisplayStub time={hhmm(first.t)} /> <span>leaves {label(first.t - clock)}</span> <TrackPillStub track={p.track} /></p>
            </>
          ) : phase === "riding" ? (
            <>
              <p className="ct-text-label">{next.i === last.i ? "Next stop is yours" : "Next stop"}</p>
              <p className={s.big}>{next.name}</p>
              <p className={s.eta}><TimeDisplayStub time={hhmm(next.t)} /> <span>{label(next.t - clock)}</span></p>
            </>
          ) : (
            <>
              <p className="ct-text-label">Arrived</p>
              <p className={s.big}>{last.name}</p>
            </>
          )}
        </div>

        <p className={s.arrive}>
          <span>Arrive {p.to}</span>
          <TimeDisplayStub time={hhmm(yourTime)} />
          {p.delayMinutes ? <span className={s.note}>with the {p.delayMinutes} min delay</span> : null}
        </p>

        <ToggleStub
          checked={remind}
          onChange={setRemind}
          label={p.complete ? "Remind me two stops out" : "Remind me 5 minutes out"}
          description={p.complete ? `Before ${last.name}, while there is time to get ready.` : "The fixture has no stops between, so the reminder uses time."}
        />

        {notice === "remind" ? (
          <p className={`${s.notice} ${s.heads}`} role="status"><IconStub name="bell" size={20} /> {p.complete ? `Two stops to ${last.name}: ${next.name}, then yours.` : `About 5 minutes to ${last.name}.`}</p>
        ) : notice === "arrived" || phase === "arrived" ? (
          <p className={`${s.notice} ${s.tap}`} role="status"><IconStub name="check" size={20} /> You're at {last.name}. Tap off with Clipper on the platform as you leave.</p>
        ) : null}

        <div className={s.replay}>
          {replaying
            ? <Button variant="secondary" size="sm" onClick={() => setReplaying(false)}>Pause replay</Button>
            : <Button variant="secondary" size="sm" onClick={startReplay}>{phase === "before" ? "Replay this ride" : "Replay from the start"}</Button>}
          <span className={s.note}>{replaying ? `Schedule replay at 60×, ${clock12(clock)}` : "Plays the published schedule at 60× speed"}</span>
        </div>
      </section>

      <section className={`card ${s.route}`} aria-labelledby="ride-stops">
        <h2 id="ride-stops" className="ct-text-heading">Stops</h2>
        <div className={s.line}>
          <span className={s.rail} aria-hidden="true" style={{ top: offsets[0], bottom: total - offsets.at(-1)! }} />
          <span className={s.done} aria-hidden="true" style={{ top: offsets[0], height: markerY - offsets[0] }} />
          <span className={`${s.marker} ${s[p.service]}`} aria-hidden="true" style={{ transform: `translateY(${markerY}px)` }} />
          <ol className={s.list}>
            {p.stations.map((x, i) => {
              const yours = i === p.stations.length - 1;
              const passed = i < pos || (phase === "arrived" && !yours);
              if (!x.time) return (
                <li key={x.id} className={`${s.pass} ${passed ? s.passed : ""}`} style={{ height: PASS_H }}>
                  <span className={s.tick} aria-hidden="true" />
                  <span>{x.name}<span className="ct-sr">{p.complete ? ", not a stop for this train" : ""}</span></span>
                </li>
              );
              return (
                <li key={x.id} className={`${s.stop} ${passed ? s.passed : ""} ${yours ? s.yours : ""}`} style={{ height: STOP_H }}>
                  <span className={s.dot} aria-hidden="true" />
                  <span className={s.name}>{x.name}{yours ? <span className={s.tag}>your stop</span> : null}</span>
                  <TimeDisplayStub time={x.time} muted={passed} />
                </li>
              );
            })}
          </ol>
        </div>
        {!p.complete ? <p className={s.note}>The prototype fixture has this train's end stops only; the stops between come from the GTFS schedule once it is generated.</p> : null}
      </section>
    </div>
  );
}
