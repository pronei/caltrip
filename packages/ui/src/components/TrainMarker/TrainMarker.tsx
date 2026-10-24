import type { CSSProperties } from "react";
import type { Service } from "../ServiceBadge/ServiceBadge";
import { cx } from "../../lib/format";
import s from "./TrainMarker.module.css";

export type TrainMarkerProps = {
  service: Service;
  /** 8px (sm, Line tier) or 10px (md, Area tier). */
  size?: "sm" | "md";
  /** Direction of travel in degrees clockwise from north; draws a small notch. Leave out when unknown. */
  heading?: number;
  /** Hidden text for screen readers: "Express train 522 near Palo Alto". */
  label: string;
  className?: string;
  style?: CSSProperties;
};

/** The dot for one train on the live map, coloured by service with a surface ring and an optional heading notch. */
export function TrainMarker({ service, size = "md", heading, label, className, style }: TrainMarkerProps) {
  const vars = { ...style, ...(heading !== undefined ? { "--ct-tm-heading": `${heading}deg` } : null) } as CSSProperties;
  return (
    <span className={cx(s.root, s[size], s[service], heading !== undefined && s.heading, className)} style={vars}>
      <span className={s.dot} aria-hidden="true" />
      <span className="ct-sr">{label}</span>
    </span>
  );
}
