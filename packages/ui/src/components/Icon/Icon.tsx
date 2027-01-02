import type { ReactNode } from "react";
import { cx } from "../../lib/format";
import type { SystemKey } from "../ConnectionMark/ConnectionMark";
import s from "./Icon.module.css";

const PATHS = {
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3.5 2" /></>,
  route: <><circle cx="6" cy="18.5" r="2" /><circle cx="18" cy="5.5" r="2" /><path d="M8 18.5h8.5a3.25 3.25 0 0 0 0-6.5h-9a3.25 3.25 0 0 1 0-6.5H16" /></>,
  list: <path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01" />,
  pin: <><path d="M12 21s-7-6.1-7-11.5a7 7 0 0 1 14 0C19 14.9 12 21 12 21z" /><circle cx="12" cy="9.5" r="2.5" /></>,
  alert: <><path d="M10.3 4.3 2.7 17.5A2 2 0 0 0 4.4 20.5h15.2a2 2 0 0 0 1.7-3L13.7 4.3a2 2 0 0 0-3.4 0z" /><path d="M12 9.5v4M12 17h.01" /></>,
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  "chevron-down": <path d="m6 9 6 6 6-6" />,
  "chevron-right": <path d="m9 6 6 6-6 6" />,
  "arrow-right": <path d="M5 12h14M13 6l6 6-6 6" />,
  "arrow-swap": <path d="M7 20V4M3.5 7.5 7 4l3.5 3.5M17 4v16M13.5 16.5 17 20l3.5-3.5" />,
  bell: <><path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15z" /><path d="M10 21h4" /></>,
  search: <><circle cx="10.5" cy="10.5" r="6.5" /><path d="m15.5 15.5 5 5" /></>,
  globe: <><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c2.4 2.5 3.7 5.5 3.7 9s-1.3 6.5-3.7 9c-2.4-2.5-3.7-5.5-3.7-9S9.6 5.5 12 3z" /></>,
  download: <path d="M12 4v11M7 10l5 5 5-5M5 20h14" />,
  bike: <><circle cx="5.5" cy="16" r="3.5" /><circle cx="18.5" cy="16" r="3.5" /><path d="M5.5 16 9 9h7l2.5 7M9 9l3.5 7L16 9M7.5 6H11M15 6.5h2.5" /></>,
  elevator: <><rect x="4" y="3" width="16" height="18" rx="2.5" /><path d="M8.5 9.5 12 6l3.5 3.5M8.5 14.5 12 18l3.5-3.5" /></>,
  parking: <><rect x="4" y="4" width="16" height="16" rx="3" /><path d="M10 17V8h3.25a2.75 2.75 0 0 1 0 5.5H10" /></>,
  wifi: <path d="M2.5 9a14 14 0 0 1 19 0M5.5 12.5a9.5 9.5 0 0 1 13 0M8.75 15.9a5 5 0 0 1 6.5 0M12 19.5h.01" />,
  back: <path d="M19 12H5M11 6l-6 6 6 6" />,
  north: <path d="M12 3.5 17.5 20 12 16.5 6.5 20z" />,
  close: <path d="M6 6l12 12M18 6 6 18" />,
  map: <path d="M9 4.5 3.5 6.5v13l5.5-2 6 2 5.5-2v-13l-5.5 2-6-2zM9 4.5v13M15 6.5v13" />,
  layers: <><path d="M12 3l9 5-9 5-9-5z" /><path d="M3 12l9 5 9-5" /><path d="M3 16l9 5 9-5" /></>,
  "commuter-train": <><rect x="6" y="2.5" width="12" height="15.5" rx="3" /><path d="M8.5 5.5h7V8h-7zM8.5 10.3h7v2.5h-7z" /><path d="M9 15.4h.01M15 15.4h.01M8.6 18.2 6.6 21.5M15.4 18.2l2 3.3" /></>,
  "metro-train": <><path d="M4.5 17V9.6A4.6 4.6 0 0 1 9.1 5h5.8a4.6 4.6 0 0 1 4.6 4.6V17a1 1 0 0 1-1 1h-13a1 1 0 0 1-1-1z" /><path d="M7.5 9h9v3.6h-9z" /><path d="M8.2 15.3h.01M15.8 15.3h.01M7.6 18.2l-2 3.3M16.4 18.2l2 3.3" /></>,
  "light-rail": <><path d="M6.5 2.5h11M12 2.5V5M9.6 9 12 5l2.4 4" /><rect x="6" y="9" width="12" height="10" rx="2.6" /><path d="M8.5 11.4h7v2.8h-7z" /><path d="M9 16.7h.01M15 16.7h.01M8.6 19.1l-1.6 2.4M15.4 19.1l1.6 2.4" /></>,
  ferry: <><path d="M2 12.5h20l-3 5.5H5z" /><path d="M5.8 12.5V8.6a1 1 0 0 1 1-1h8.3a1 1 0 0 1 .9.5l2.3 4.4" /><path d="M9.3 7.6V4.8h3.6v2.8M9 10.1h.01M12.2 10.1h.01M15.2 10.1h.01" /><path d="M2.5 21c1.6 0 1.6-1.2 3.2-1.2s1.6 1.2 3.2 1.2 1.6-1.2 3.2-1.2 1.6 1.2 3.2 1.2 1.6-1.2 3.2-1.2 1.6 1.2 3.2 1.2" /></>,
} satisfies Record<string, ReactNode>;

export type IconName = keyof typeof PATHS;
/** Every icon in the set, in the order the preview shows them. */
export const ICON_NAMES = Object.keys(PATHS) as IconName[];

/** The vehicle glyph each system's trains are drawn with: a kind of vehicle, never an agency's mark. */
export const KIND_ICON: Record<SystemKey, IconName> = {
  caltrain: "commuter-train",
  rail: "commuter-train",
  bart: "metro-train",
  vta: "light-rail",
  muni: "light-rail",
  sacrt: "light-rail",
  ferry: "ferry",
};

export type IconProps = {
  name: IconName;
  /** 24 (default), 20 inside buttons, 16 inline with small text; 17, 19 and 28 for the vehicle glyphs (28 standing alone). */
  size?: 16 | 17 | 19 | 20 | 24 | 28;
  /** Accessible name. Leave it out when a visible word sits beside the icon: it is then hidden from assistive tech. */
  label?: string;
  className?: string;
};

/** Stroke icons on a 24px grid, 1.8 stroke, round caps: the set the screens need and nothing more. */
export function Icon({ name, size = 24, label, className }: IconProps) {
  return (
    <svg
      className={cx(s.root, className)}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      focusable="false"
      {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}
    >
      {PATHS[name]}
    </svg>
  );
}
