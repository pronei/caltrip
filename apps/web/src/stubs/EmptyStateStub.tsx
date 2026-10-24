import type { ReactNode } from "react";
import { RouteMarkStub } from "./RouteMarkStub";
// Stub for @caltrip/ui EmptyState (docs/kit.md › Content).
export type EmptyStateStubProps = { title: string; body?: ReactNode; children?: ReactNode; headingLevel?: 1 | 2 | 3 };

export function EmptyStateStub({ title, body, children, headingLevel = 2 }: EmptyStateStubProps) {
  const H = `h${headingLevel}` as "h2";
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center", gap: 12, padding: 32, background: "var(--ct-surface)", borderRadius: "var(--ct-radius-card)" }}>
      <div style={{ width: "100%", maxWidth: 260, opacity: 0.4 }}><RouteMarkStub /></div>
      <H className="ct-text-heading" style={{ margin: 0 }}>{title}</H>
      {body ? <p className="ct-text-body" style={{ margin: 0, color: "var(--ct-ink-2)" }}>{body}</p> : null}
      {children}
    </div>
  );
}
