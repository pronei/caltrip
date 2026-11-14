const MINUTE = 60_000;

// values.ts's reducedMotion(), restated: importing it would tie every page that reads the clock to the
// motion values chunk. Read at call time; false where there is no matchMedia.
const reduced = () => typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Phase-locks every looping animation under root (pseudo-elements included) to the document timeline.
 * Only loops: a finite animation or a transition under the same root is left alone, never finished early.
 */
export function beat(root: Element): void {
  if (reduced() || typeof root.getAnimations !== "function") return;
  for (const animation of root.getAnimations({ subtree: true })) {
    try {
      if (animation.effect?.getTiming().iterations === Infinity) animation.startTime = 0;
    } catch {
      // One animation refusing the assignment must not stop the rest beating.
    }
  }
}

// Each subscription is its own wrapper function, so subscribing the same fn twice gives two subscriptions.
const subscriptions = new Set<() => void>();
let timer: ReturnType<typeof setTimeout> | undefined;
let lastMinute = 0;

const minuteNow = () => Math.floor(Date.now() / MINUTE);

/** One pending timer for the next boundary while anyone listens; none otherwise. */
function rearm(): void {
  clearTimeout(timer);
  // A callback may have removed the last subscriber; do not leave a timer behind.
  if (subscriptions.size) timer = setTimeout(fireAndRearm, MINUTE - (Date.now() % MINUTE));
}

function fireAndRearm(): void {
  const minute = minuteNow();
  if (minute !== lastMinute) {
    lastMinute = minute;
    for (const subscription of [...subscriptions]) {
      // Skip anyone who unsubscribed earlier in this same pass.
      if (!subscriptions.has(subscription)) continue;
      try {
        subscription();
      } catch {
        // A throwing subscriber must not starve the others or the re-arm.
      }
    }
  }
  rearm();
}

// Timers are throttled while hidden; on return, catch up once, then realign to the boundary.
const onVisibility = () => document.visibilityState === "visible" && fireAndRearm();

/** Calls fn at each wall-clock minute boundary from one shared timer. Returns unsubscribe. */
export function onMinute(fn: () => void): () => void {
  if (typeof document === "undefined") return () => {};
  const subscription = () => fn();
  if (!subscriptions.size) {
    lastMinute = minuteNow();
    document.addEventListener("visibilitychange", onVisibility);
  }
  subscriptions.add(subscription);
  rearm();
  return () => {
    if (!subscriptions.delete(subscription) || subscriptions.size) return;
    clearTimeout(timer);
    document.removeEventListener("visibilitychange", onVisibility);
  };
}
