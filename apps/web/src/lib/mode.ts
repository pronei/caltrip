/**
 * Which clock and which real-time layer the app runs on. Safe in islands: two build-time constants.
 *
 * - By default (production, previews, `pnpm dev`) "now" is the rider's clock as the live service corrects it (its
 *   heartbeat measures the device's error; `lib/live.ts` › `useNow`), read in America/Los_Angeles, and
 *   the only real-time values are the live service's. Pages render what is true all day; islands pick the next
 *   trains after hydration.
 * - `PUBLIC_SCENARIO=1` (development, tests, screenshots only; the deploy workflow never sets it) runs the labelled
 *   fixture scenario instead: Thursday, October 22, 2026, 5:57 PM, with its illustrative tracks, delays, alerts and
 *   connection times, rendered into the HTML.
 */
export const SCENARIO: boolean = import.meta.env.PUBLIC_SCENARIO === "1";

/**
 * Where `services/live` runs, or "" for no live layer (schedule only). A build reads `PUBLIC_LIVE_URL` (the deploy
 * workflow passes the repository variable); the dev server falls back to `pnpm live:dev` on :8787. The scenario
 * never subscribes: its moment isn't now.
 */
export const LIVE_URL: string = SCENARIO ? "" : import.meta.env.PUBLIC_LIVE_URL || (import.meta.env.DEV ? "http://localhost:8787" : "");

/**
 * A replay (recorded 511 polls on a virtual clock, labelled illustrative) is shown only by the dev server. A built
 * site shows the service's values only when they come from 511, so nothing illustrative reaches production even if
 * the service were started without its key.
 */
export const ACCEPT_REPLAY: boolean = Boolean(import.meta.env.DEV);
