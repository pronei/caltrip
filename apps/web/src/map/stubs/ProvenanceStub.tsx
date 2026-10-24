// Stub of the kit's Provenance, copied from the kit branch (PR "kit: Foundations", not merged yet) with the same
// props and copy; swap for import { Provenance } from "@caltrip/ui" when it merges.
import { cx } from "../format";
import s from "./ProvenanceStub.module.css";

export type ProvenanceSource = "schedule" | "live" | "illustrative";
export type ProvenanceStubProps = {
  source: ProvenanceSource;
  /** One more plain sentence. */
  detail?: string;
  className?: string;
};

const LINE: Record<ProvenanceSource, string> = {
  schedule: "From the published timetable",
  live: "Live from 511",
  illustrative: "[ILLUSTRATIVE] values for the prototype",
};

/** The data-source line under anything that shows times: published timetable, live from 511, or illustrative. */
export function ProvenanceStub({ source, detail, className }: ProvenanceStubProps) {
  return (
    <p className={cx(s.root, s[source], className)}>
      <span className={s.source}>{LINE[source]}.</span>
      {detail ? <> {detail}</> : null}
    </p>
  );
}
