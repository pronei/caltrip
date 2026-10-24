// Stub for @caltrip/ui OfflineBanner (docs/kit.md › Overlays and feedback).
export type OfflineBannerStubProps = { children: string };

export function OfflineBannerStub({ children }: OfflineBannerStubProps) {
  return (
    <p role="status" style={{ margin: 0, padding: "8px 16px", background: "var(--ct-sand)", color: "var(--ct-sand-ink)", fontSize: 13, lineHeight: "18px", fontWeight: 700, borderRadius: 12 }}>
      {children}
    </p>
  );
}
