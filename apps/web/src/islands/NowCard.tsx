import { Button, ServiceBadge, TrainChip } from "@caltrip/ui";

/** First island: proves the kit renders on React 19 in Astro while the Design canvas mounts the same code on React 18. */
export default function NowCard() {
  const arrow = (
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
  );
  return (
    <section
      aria-labelledby="trip"
      style={{ background: "var(--ct-surface)", borderRadius: "var(--ct-radius-hero)", boxShadow: "var(--ct-shadow-card)", padding: "var(--ct-space-4)", display: "flex", flexDirection: "column", gap: "var(--ct-space-3)" }}
    >
      <p className="ct-text-label" style={{ color: "var(--ct-ink-3)" }}>Your evening trip</p>
      <h1 id="trip" className="ct-text-title">San Francisco → Palo Alto</h1>
      <div style={{ display: "flex", alignItems: "center", gap: "var(--ct-space-2)" }}>
        <ServiceBadge service="express" />
        <TrainChip number={526} service="express" />
        <span className="ct-text-time">6:20 → 6:59</span>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) auto", gap: "var(--ct-space-2)" }}>
        <Button variant="primary" icon={arrow} iconPosition="end">Start this trip</Button>
        <Button variant="secondary">Remind me</Button>
      </div>
    </section>
  );
}
