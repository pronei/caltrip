// What this device says, read in the browser only: its storage, if the page may use it, and the theme the page shows.
import type { Theme } from "./style";

/** The device's localStorage, or none where reading it throws (blocked storage, some private windows). */
export function storage(): Storage | undefined {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}

/** The theme the page shows: the one forced on the document element, else the system's. */
export function currentTheme(): Theme {
  const forced = document.documentElement.dataset.theme;
  if (forced === "light" || forced === "dark") return forced;
  return matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}
