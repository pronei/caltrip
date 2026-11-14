import { reducedMotion } from "./values";

const MINUTE = 60_000;

/** Phase-locks every running CSS animation under root (pseudo-elements included) to the document timeline. */
export function beat(root: Element): void {
  if (reducedMotion() || typeof root.getAnimations !== "function") return;
  for (const animation of root.getAnimations({ subtree: true })) {
    try {
      animation.startTime = 0;
    } catch {
      // One animation refusing the assignment must not stop the rest beating.
    }
  }
}

type Subscription = { fn: () => void };

const subscriptions = new Set<Subscription>();
let timer: ReturnType<typeof setTimeout> | undefined;
let lastMinute = 0;

const minuteNow = () => Math.floor(Date.now() / MINUTE);

function arm(): void {
  timer = setTimeout(() => {
    fire();
    // A callback may have removed the last subscriber; do not leave a timer behind.
    if (subscriptions.size > 0) arm();
  }, MINUTE - (Date.now() % MINUTE));
}

function fire(): void {
  const minute = minuteNow();
  if (minute === lastMinute) return;
  lastMinute = minute;
  for (const subscription of [...subscriptions]) {
    // Skip anyone who unsubscribed earlier in this same pass.
    if (!subscriptions.has(subscription)) continue;
    try {
      subscription.fn();
    } catch {
      // A throwing subscriber must not starve the others or the re-arm.
    }
  }
}

function onVisibility(): void {
  if (document.visibilityState !== "visible") return;
  // Timers are throttled while hidden; catch up once, then realign to the boundary.
  clearTimeout(timer);
  fire();
  if (subscriptions.size > 0) arm();
}

/** Calls fn at each wall-clock minute boundary from one shared timer. Returns unsubscribe. */
export function onMinute(fn: () => void): () => void {
  if (typeof document === "undefined") return () => {};
  const subscription: Subscription = { fn };
  if (subscriptions.size === 0) {
    lastMinute = minuteNow();
    document.addEventListener("visibilitychange", onVisibility);
    arm();
  }
  subscriptions.add(subscription);
  return () => {
    if (!subscriptions.delete(subscription) || subscriptions.size > 0) return;
    clearTimeout(timer);
    timer = undefined;
    document.removeEventListener("visibilitychange", onVisibility);
  };
}
