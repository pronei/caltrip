/**
 * What a Plan row says about itself next to the others. Pure and tiny: it is in the page's first script, so
 * everything that needs the schedule stays in `lib/trips.ts`, loaded after hydration.
 */

/** A row as the comparison sees it: expected instants (the schedule's, moved by 511's delay where there is one). */
export type Contender = {
  train: number;
  /** Epoch ms the train leaves and gets in. */
  leavesAt: number;
  arrivesAt: number;
  /** Cancelled or already gone: not a train you can catch, so it is neither compared nor compared with. */
  out?: boolean;
  /** A delay from 511 is counted in the two instants. */
  late?: boolean;
};

const minutes = (ms: number) => Math.round(ms / 60_000);

/**
 * One line, only where it is true: "First to arrive" for the train that gets in first, and for a train that leaves
 * later than the one before it and still gets in earlier, how much later and how much earlier. Otherwise nothing.
 * `rows` are in scheduled order; the one before is the nearest earlier row that can still be caught.
 */
export function compare(rows: Contender[], i: number): string | null {
  const r = rows[i]!;
  if (r.out) return null;
  const running = rows.filter((x) => !x.out);
  const before = rows.slice(0, i).reverse().find((x) => !x.out);
  const first = r.arrivesAt === Math.min(...running.map((x) => x.arrivesAt));
  const over = before && r.leavesAt > before.leavesAt && r.arrivesAt < before.arrivesAt ? before : null;
  const parts: string[] = [];
  if (first) parts.push("First to arrive");
  if (over) parts.push(`leaves ${minutes(r.leavesAt - over.leavesAt)} min later than the ${over.train}, arrives ${minutes(over.arrivesAt - r.arrivesAt)} min earlier`);
  if (!parts.length) return null;
  const line = parts.join(" · ");
  const counted = r.late || (over && over.late);
  const text = first ? line : line[0]!.toUpperCase() + line.slice(1);
  return counted ? `${text} (with delays from 511)` : text;
}
