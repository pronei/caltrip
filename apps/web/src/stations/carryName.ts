/**
 * The picked row's name Carries to the pane's title. The pane scrolls, so it would clip a title that starts outside it:
 * a copy flies over the page in its place, and the title shows when it lands. The pane itself is still arriving as this
 * is measured, so its own travel is taken off: the copy lands where the title will be.
 */
import { move, reducedMotion } from "@caltrip/ui";

/** The name in the row that has focus (the row a station is opened from), where it is now; null when it wasn't a row. */
export function rowName(): { box: DOMRect; size: number } | null {
  const name = document.activeElement?.closest("[data-row] a")?.querySelector(".ct-sr + span");
  return name ? { box: name.getBoundingClientRect(), size: parseFloat(getComputedStyle(name).fontSize) } : null;
}

/** Starts the copy off; returns what ends it at once (the pane closes, or changes station). */
export function carryName(from: NonNullable<ReturnType<typeof rowName>>, title: HTMLElement): () => void {
  const panel = title.closest<HTMLElement>("[role=dialog]");
  if (!panel?.parentElement || reducedMotion()) return () => {};
  const to = title.getBoundingClientRect(), travel = new DOMMatrix(getComputedStyle(panel).transform);
  const copy = title.cloneNode(true) as HTMLElement;
  for (const a of ["id", "data-vt", "style"]) copy.removeAttribute(a);
  copy.dataset.carried = "";
  copy.setAttribute("aria-hidden", "true");
  Object.assign(copy.style, {
    position: "fixed", zIndex: "21", margin: "0", left: `${to.left - travel.e}px`, top: `${to.top - travel.f}px`, width: `${Math.ceil(to.width) + 1}px`,
    transformOrigin: "0 0", pointerEvents: "none",
  });
  panel.after(copy);
  title.style.opacity = "0";
  const end = () => { copy.remove(); title.style.opacity = ""; };
  const x = from.box.left - (to.left - travel.e), y = from.box.top - (to.top - travel.f);
  const scale = from.size / parseFloat(getComputedStyle(title).fontSize);
  const flight = move(copy, { transform: "none" }, { from: { transform: `translate(${x}px, ${y}px) scale(${scale})` }, curve: "glide", px: Math.hypot(x, y) });
  if (!flight) return end(), () => {};
  flight.addEventListener("finish", end);
  return () => { flight.cancel(); end(); };
}
