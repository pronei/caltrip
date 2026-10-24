import { Button, ServiceBadge, TrainChip } from "@caltrip/ui";
import { formatTime, type Departure } from "@caltrip/data";

export type NowCardProps = {
  fromName: string;
  toName: string;
  departure: Departure;
};

/** First island: proves the kit renders on React 19 in Astro while the Design canvas mounts the same code on React 18. */
export default function NowCard({ fromName, toName, departure }: NowCardProps) {
  // The kit's badge knows Express, Limited and Local; weekend and South County trains are locals.
  const service = departure.service === "express" || departure.service === "limited" ? departure.service : "local";
  const arrow = (
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
  );
  return (
    <section
      aria-labelledby="trip"
      style={{ background: "var(--ct-surface)", borderRadius: "var(--ct-radius-hero)", boxShadow: "var(--ct-shadow-card)", padding: "var(--ct-space-4)", display: "flex", flexDirection: "column", gap: "var(--ct-space-3)" }}
    >
      <p className="ct-text-label" style={{ color: "var(--ct-ink-3)" }}>Your evening trip</p>
      <h1 id="trip" className="ct-text-title">{fromName} → {toName}</h1>
      <div style={{ display: "flex", alignItems: "center", gap: "var(--ct-space-2)" }}>
        <ServiceBadge service={service} />
        <TrainChip number={departure.train} service={service} />
        <span className="ct-text-time">{formatTime(departure.departs)} → {departure.arrives ? formatTime(departure.arrives) : ""}</span>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) auto", gap: "var(--ct-space-2)" }}>
        <Button variant="primary" icon={arrow} iconPosition="end">Start this trip</Button>
        <Button variant="secondary">Remind me</Button>
      </div>
    </section>
  );
}
