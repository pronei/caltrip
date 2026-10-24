import s from "./RouteMarkStub.module.css";
// Stub for @caltrip/ui RouteMark (docs/kit.md › Foundations): a hairline with 31 ticks, one per station.
export type RouteMarkStubProps = { progress?: number; active?: number; orientation?: "horizontal" | "vertical"; labelled?: boolean; className?: string };
const N = 31;

export function RouteMarkStub({ progress = 0, active, orientation = "horizontal", labelled = false, className }: RouteMarkStubProps) {
  const vertical = orientation === "vertical";
  const filled = Math.round(progress * (N - 1));
  const a11y = labelled ? { role: "img", "aria-label": "Caltrain line, 31 stations" } : { "aria-hidden": true as const };
  return (
    <svg className={[s.root, vertical ? s.vertical : s.horizontal, className].filter(Boolean).join(" ")}
      viewBox={vertical ? "0 0 12 300" : "0 0 300 12"} preserveAspectRatio="none" {...a11y}>
      {vertical
        ? <line x1="6" y1="0" x2="6" y2="300" className={s.line} vectorEffect="non-scaling-stroke" />
        : <line x1="0" y1="6" x2="300" y2="6" className={s.line} vectorEffect="non-scaling-stroke" />}
      {Array.from({ length: N }, (_, i) => {
        const p = 1 + (i * 298) / (N - 1);
        const cls = i <= filled && progress > 0 ? s.on : s.tick;
        return vertical
          ? <line key={i} x1="2" y1={p} x2="10" y2={p} className={cls} vectorEffect="non-scaling-stroke" />
          : <line key={i} x1={p} y1="2" x2={p} y2="10" className={cls} vectorEffect="non-scaling-stroke" />;
      })}
      {active !== undefined ? (
        <circle cx={vertical ? 6 : 1 + (active * 298) / (N - 1)} cy={vertical ? 1 + (active * 298) / (N - 1) : 6} r="3.5" className={s.ring} vectorEffect="non-scaling-stroke" />
      ) : null}
    </svg>
  );
}
