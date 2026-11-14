import { cx } from "../../lib/format";
import s from "./Skeleton.module.css";

export type SkeletonProps = {
  /** The shape it stands in for: a DepartureRow, a card, a hero time, or lines of text. */
  variant?: "row" | "card" | "time" | "text";
  /** Lines of text (`text`, `card`). Default 3 for text, 2 for card. */
  lines?: number;
  /** Repeat the shape, e.g. five rows for a board. */
  count?: number;
  className?: string;
};

function Lines({ n }: { n: number }) {
  return <>{Array.from({ length: n }, (_, i) => <span key={i} className={cx(s.bone, "ct-shimmer", s.line, i === n - 1 && n > 1 && s.short)} />)}</>;
}

function Shape({ variant, lines }: { variant: NonNullable<SkeletonProps["variant"]>; lines?: number }) {
  if (variant === "row") {
    return (
      <span className={s.row}>
        <span className={cx(s.bone, "ct-shimmer", s.chip)} />
        <span className={cx(s.bone, "ct-shimmer", s.clock)} />
        <span className={cx(s.bone, "ct-shimmer", s.dest)} />
        <span className={cx(s.bone, "ct-shimmer", s.until)} />
      </span>
    );
  }
  if (variant === "card") {
    return (
      <span className={s.card}>
        <span className={cx(s.bone, "ct-shimmer", s.title)} />
        <Lines n={lines ?? 2} />
      </span>
    );
  }
  if (variant === "time") return <span className={cx(s.bone, "ct-shimmer", s.time)} />;
  return <span className={s.text}><Lines n={lines ?? 3} /></span>;
}

/** Shimmer placeholders shaped like the component they stand in for, so the layout does not jump when data arrives. */
export function Skeleton({ variant = "text", lines, count = 1, className }: SkeletonProps) {
  return (
    <div className={cx(s.root, "ct-motion", className)} aria-busy="true">
      <span className="ct-sr">Loading</span>
      <span className={s.shapes} aria-hidden="true">
        {Array.from({ length: count }, (_, i) => <Shape key={i} variant={variant} lines={lines} />)}
      </span>
    </div>
  );
}
