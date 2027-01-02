/** The station pane's address, and which clicks open it: pure, in the page's first script (nothing the pane's own chunk
 * imports: a module both use would be one more file to fetch first). */
import type { StationsList } from "../lib/stationsList";

/** The station an address opens, as an index into the list's; null when it names none, or none that is there. */
export function stationFromAddress(search: string, list: StationsList): number | null {
  const id = new URLSearchParams(search).get("station");
  const i = id ? list.stations.findIndex((s) => s.id === id) : -1;
  return i < 0 ? null : i;
}

/** The address's search with this station open, or none; what else it holds stays. An id's colon is left readable. */
export function addressWith(search: string, id: string | null): string {
  const p = new URLSearchParams(search);
  if (id) p.set("station", id);
  else p.delete("station");
  const s = p.toString().replaceAll("%3A", ":");
  return s ? `?${s}` : "";
}

/** The station has a page of its own, which its link opens: not a stop on the Lines view. The pane asks the same, in its own chunk. */
export const hasPage = ({ href }: { href: string }): boolean => !href.includes("?");

/** A click that would follow a link in this tab: with a modifier, or another button, it is the browser's. */
export const plainClick = (e: { button: number; metaKey: boolean; ctrlKey: boolean; shiftKey: boolean; altKey: boolean }): boolean =>
  e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;
