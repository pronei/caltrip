import { cx, formatAge } from "../../lib/format";
import s from "./Provenance.module.css";

export type ProvenanceSource = "schedule" | "live" | "illustrative";
export type ProvenanceProps = {
  /** Where the numbers above came from: the published GTFS timetable, the 511 real-time feed, or prototype fixtures. Without it, only `detail`: the sentence on a screen whose Sources card says where the numbers come from. */
  source?: ProvenanceSource;
  /** One more sentence, e.g. "Tracks appear for the next hour, from live data." */
  detail?: string;
  /** When the data was fetched. For `live` it becomes "updated 8 s ago"; for `schedule`, "as of Oct 22". */
  asOf?: Date;
  /** The clock to measure `asOf` against. Defaults to the time of render. */
  now?: Date;
  className?: string;
};

const DATE = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" });

function line(source: ProvenanceSource, asOf?: Date, now?: Date): string {
  if (source === "live") {
    if (!asOf) return "Live from 511";
    const age = ((now ?? new Date()).getTime() - asOf.getTime()) / 1000;
    return `Live from 511, updated ${formatAge(age)} ago`;
  }
  if (source === "schedule") return asOf ? `From the published timetable, as of ${DATE.format(asOf)}` : "From the published timetable";
  return "[ILLUSTRATIVE] values for the prototype";
}

/** The data-source line under tables and cards: published timetable, live from 511, or illustrative. */
export function Provenance({ source, detail, asOf, now, className }: ProvenanceProps) {
  return (
    <p className={cx(s.root, source && s[source], className)}>
      {source ? <><span className={s.source}>{line(source, asOf, now)}.</span>{detail ? " " : null}</> : null}
      {detail}
    </p>
  );
}
