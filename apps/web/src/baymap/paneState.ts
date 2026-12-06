// Whether the desktop's side pane is put away: the rider's choice, kept on this device. The map page's head applies it
// before first paint (BayMapPage.astro sets PANE_ATTR on the document element, which the island's CSS keys on); the
// island reads it again after hydration and keeps the attribute in step with the button.
import { WIDE } from "./camera";

export const PANE_KEY = "caltrip.mapPane";
/** On the document element while the choice is "away"; BayMap.module.css moves the pane and the chrome on it. */
export const PANE_ATTR = "data-map-pane";
/**
 * Set on the document element when the island hydrates. Without it after 5 s of the page being visible, the head's
 * script takes PANE_ATTR away again: a pane put away with no script to bring it back would hide the page's lists and
 * links.
 */
export const ISLAND_ATTR = "data-map-island";
/** How long the head's script waits for the island, while the page is visible, before it shows the pane. */
export const ISLAND_WAIT_MS = 5000;
export type PaneChoice = "open" | "away";

/** What was saved: "open" on anything else, or when storage throws. */
export function loadPane(storage: Pick<Storage, "getItem"> | undefined): PaneChoice {
  try {
    return storage?.getItem(PANE_KEY) === "away" ? "away" : "open";
  } catch {
    return "open";
  }
}

/** Never throws: with storage blocked or full the choice lasts the visit. */
export function savePane(storage: Pick<Storage, "setItem"> | undefined, c: PaneChoice): void {
  try {
    storage?.setItem(PANE_KEY, c);
  } catch {
    // The pane still moves; the next visit opens it.
  }
}

/** The pane is away only from 900px: below it the sheet's heights do this job. */
export function paneAway(choice: PaneChoice, width: number): boolean {
  return choice === "away" && width >= WIDE;
}
