import { RouteMarkStub } from "./RouteMarkStub";
// Stub for @caltrip/ui HeritageLine (docs/kit.md › Content).
export type HeritageLineStubProps = { text?: string; showMark?: boolean };

export function HeritageLineStub({ text = "The oldest continually operating railroad west of the Mississippi, since 1863.", showMark = true }: HeritageLineStubProps) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      {showMark ? <RouteMarkStub /> : null}
      <p className="ct-text-small" style={{ margin: 0, color: "var(--ct-ink-3)" }}>{text}</p>
    </div>
  );
}
