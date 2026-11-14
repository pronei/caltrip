interface ImportMetaEnv {
  /** Cloudflare R2 URL of caltrain-corridor.pmtiles; empty means the committed dev fixture. */
  readonly PMTILES_URL?: string;
  readonly TRANSIT_511_API_KEY?: string;
  /** services/live, e.g. https://caltrip-live.fly.dev; empty means no live layer in a build (lib/mode.ts). */
  readonly PUBLIC_LIVE_URL?: string;
  /** "1" runs the labelled fixture scenario (Oct 22, 2026, 5:57 PM) instead of the real clock. Never in production. */
  readonly PUBLIC_SCENARIO?: string;
}
