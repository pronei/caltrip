import type { Direction } from "@caltrip/data";

/**
 * What heads Now's desk board: the hero's train when the board lists the trains after it, otherwise the origin and the
 * direction. On its own, without `board.ts` and the schedule code it brings, because it is in the page's first script.
 */
export function boardHeading(hero: { train: string | number } | null, origin: string, direction: Direction): { title: string; sub: string | null } {
  const way = direction === "sb" ? "southbound" : "northbound";
  return hero ? { title: `After the ${hero.train}`, sub: `${origin}, ${way}` } : { title: `Next trains · ${origin} ${way}`, sub: null };
}
