// Escape on the map (docs/map.md): it closes the topmost thing open, one a press, and gives focus back. The train's
// card beside its mark, then a phone's risen sheet (to peek), then the picked train. In a chunk of its own, loaded
// after hydration: the island hands in only what it alone can do. One listener on the window, so whatever is open in
// the page (the kit's InfoTip stops the key, a Dialog and the Lines view mark it handled) has had it first.
export interface EscapeHost {
  /** A train is picked (followed), drawn or not. */
  picked(): boolean;
  hideCard(): void;
  lower(): void;
  letGo(): void;
}

const SYSTEMS = "[data-systems-button]";
const HANDLE = "[data-sheet-glance], [data-sheet-handle]";
const PANE_BUTTON = '[aria-controls="map-pane"]:not([data-floating-glance])';

export function listenForEscape(shell: HTMLElement, host: EscapeHost): () => void {
  /** What raised the sheet: the Systems button, or its own handle or glance. */
  let opener = HANDLE;
  const focus = (selector: string) => shell.querySelector<HTMLElement>(selector)?.focus({ preventScroll: true });
  /** Runs `then` once the page shows the sheet at peek (the glance takes the handle's place as it lands there). */
  const atPeek = (then: () => void, tries = 20) => {
    if (shell.dataset.sheet === "peek" || !tries) return then();
    requestAnimationFrame(() => atPeek(then, tries - 1));
  };
  const onClick = (e: MouseEvent) => {
    const t = e.target as Element | null;
    if (t?.closest?.(SYSTEMS)) opener = SYSTEMS;
    else if (shell.dataset.sheet === "peek" && t?.closest?.(HANDLE)) opener = HANDLE;
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== "Escape" || e.defaultPrevented || e.isComposing) return;
    const view = shell.dataset.shortcut, at = document.activeElement;
    if (shell.querySelector("[data-train-card][data-open]")) {
      e.preventDefault();
      return host.hideCard();
    }
    // Lines lets its own picks go (lines/lines.tsx), a train's or a station's, before the sheet comes down.
    if (view === "lines" && (host.picked() || /[?&]stop=/.test(location.search))) return;
    // From 900px the sheet is the side pane, whose height means nothing.
    if (shell.dataset.sheet !== "peek" && !matchMedia("(min-width: 900px)").matches) {
      e.preventDefault();
      const inside = Boolean(at?.closest("section") && shell.contains(at)), to = opener;
      opener = HANDLE;
      host.lower();
      if (inside) atPeek(() => focus(to));
      return;
    }
    if (view === "station" || !host.picked()) return;
    e.preventDefault();
    const floating = Boolean(at?.closest("[data-floating-glance]"));
    host.letGo();
    // The floating glance goes with its train: focus to the button that opens the same panel.
    if (floating) focus(PANE_BUTTON);
  };
  // The click before the island hears it, while the shell still says where the sheet was.
  shell.addEventListener("click", onClick, true);
  addEventListener("keydown", onKey);
  return () => {
    shell.removeEventListener("click", onClick, true);
    removeEventListener("keydown", onKey);
  };
}
