// Stub of the kit's Sheet (docs/kit.md › Overlays and feedback) for the map, until the kit's Overlays group merges;
// then import { Sheet } from "@caltrip/ui". The map's sheet never closes, so this stub has no open/onClose: it is a
// non-modal bottom sheet on phones (peek or half height, from the grab handle) and a side panel on wide screens.
import type { ReactNode } from "react";
import { cx } from "../format";
import s from "./SheetStub.module.css";

export type SheetHeight = "peek" | "half";

export type SheetStubProps = {
  /** id of the heading that names the sheet. */
  labelledBy: string;
  height: SheetHeight;
  onHeightChange: (height: SheetHeight) => void;
  /** Stays in view above the scrolling body. */
  header?: ReactNode;
  children: ReactNode;
  className?: string;
};

export function SheetStub({ labelledBy, height, onHeightChange, header, children, className }: SheetStubProps) {
  const expanded = height === "half";
  return (
    <section className={cx(s.root, s[height], "ct-motion", className)} aria-labelledby={labelledBy}>
      <button type="button" className={s.handle} aria-expanded={expanded} aria-label={expanded ? "Show less of the sheet" : "Show more of the sheet"} onClick={() => onHeightChange(expanded ? "peek" : "half")}>
        <span className={s.grip} aria-hidden="true" />
      </button>
      {header ? <div className={s.header}>{header}</div> : null}
      <div className={s.body}>{children}</div>
    </section>
  );
}
