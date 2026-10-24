// Stub for @caltrip/ui LogoWell (docs/kit.md › Content): dashed well with an abbreviation until an agency supplies a mark. Never a real logo.
export type LogoWellStubProps = { abbr: string; src?: string; alt?: string };

export function LogoWellStub({ abbr, src, alt = "" }: LogoWellStubProps) {
  return (
    <span aria-hidden={src ? undefined : true} style={{ flex: "none", display: "inline-grid", placeItems: "center", width: 36, height: 28, boxSizing: "border-box", border: "1px dashed var(--ct-ink-3)", borderRadius: 6, fontSize: 9, lineHeight: "10px", fontWeight: 800, letterSpacing: ".04em", color: "var(--ct-ink-2)", textAlign: "center" }}>
      {src ? <img src={src} alt={alt} width={32} height={24} /> : abbr}
    </span>
  );
}
