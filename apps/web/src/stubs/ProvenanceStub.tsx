// Stub for @caltrip/ui Provenance (docs/kit.md › Foundations): the data-source line under tables and cards.
export type ProvenanceStubProps = { source: "schedule" | "live" | "illustrative"; detail?: string; ageSeconds?: number; className?: string };

export function ProvenanceStub({ source, detail, ageSeconds = 8, className }: ProvenanceStubProps) {
  const copy = source === "schedule" ? "From the published timetable" : source === "live" ? `Live from 511, updated ${ageSeconds} s ago` : "[ILLUSTRATIVE] values for the prototype";
  return (
    <p className={["ct-text-small", className].filter(Boolean).join(" ")} style={{ color: "var(--ct-ink-3)", margin: 0, fontSize: 12 }}>
      {copy}{detail ? `. ${detail}` : ""}
    </p>
  );
}
