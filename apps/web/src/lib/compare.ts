/**
 * What a Plan row says about itself next to the others. It is only needed once a row is open, so it loads with the
 * open row's code (`islands/PlanDetail.tsx`), not in the page's first script.
 */

/** A row as the comparison sees it: expected instants (the schedule's, moved by 511's delay where there is one). */
export type Contender = {
  train: number;
  /** Epoch ms the train leaves and gets in. */
  leavesAt: number;
  arrivesAt: number;
  /** Cancelled or already gone: not a train you can catch, so it is neither compared nor compared with. */
  out?: boolean;
  /** Minutes late by 511, already counted in the two instants (0 or absent: on the timetable's). */
  delay?: number;
};

const minutes = (ms: number) => Math.round(ms / 60_000);
/** The row on the timetable alone: its instants without 511's delay. */
const scheduled = (x: Contender): Contender => (x.delay ? { ...x, leavesAt: x.leavesAt - x.delay * 60_000, arrivesAt: x.arrivesAt - x.delay * 60_000, delay: 0 } : x);

/** Whether row `i` gets in first, and the row before it that it overtakes (leaves later, arrives earlier), if any. */
function claims(rows: Contender[], i: number) {
  const r = rows[i]!;
  const running = rows.filter((x) => !x.out);
  const before = rows.slice(0, i).reverse().find((x) => !x.out);
  const first = r.arrivesAt === Math.min(...running.map((x) => x.arrivesAt));
  const over = before && r.leavesAt > before.leavesAt && r.arrivesAt < before.arrivesAt ? before : null;
  return { first, over };
}

/**
 * One line, only where it is true: "First to arrive" for the train that gets in first, and for a train that leaves
 * later than the one before it and still gets in earlier, how much later and how much earlier. Otherwise nothing.
 * `rows` are in scheduled order; the one before is the nearest earlier row that can still be caught. The line says
 * "(with delays from 511)" whenever a delay decided it: this train's, the one it names, or another train's that changed
 * who is first (#146).
 */
export function compare(rows: Contender[], i: number): string | null {
  const r = rows[i]!;
  if (r.out) return null;
  const { first, over } = claims(rows, i);
  const parts: string[] = [];
  if (first) parts.push("First to arrive");
  if (over) parts.push(`leaves ${minutes(r.leavesAt - over.leavesAt)} min later than the ${over.train}, arrives ${minutes(over.arrivesAt - r.arrivesAt)} min earlier`);
  if (!parts.length) return null;
  const line = parts.join(" · ");
  const counted = Boolean(r.delay || over?.delay) || (first && !claims(rows.map(scheduled), i).first);
  const text = first ? line : line[0]!.toUpperCase() + line.slice(1);
  return counted ? `${text} (with delays from 511)` : text;
}
