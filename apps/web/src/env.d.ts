interface ImportMetaEnv {
  /** Cloudflare R2 URL of caltrain-corridor.pmtiles; empty means the committed dev fixture. */
  readonly PMTILES_URL?: string;
  /** Region ids the switch offers on top of the ones listed in lib/region.ts, as "sac". Tests only (`pnpm build:listed`). */
  readonly LIST_REGIONS?: string;
  readonly TRANSIT_511_API_KEY?: string;
  /** services/live, e.g. https://caltrip-live.fly.dev; empty means no live layer in a build (lib/mode.ts). */
  readonly PUBLIC_LIVE_URL?: string;
  /** "1" runs the labelled fixture scenario (Oct 22, 2026, 5:57 PM) instead of the real clock. Never in production. */
  readonly PUBLIC_SCENARIO?: string;
  /** Cloudflare Web Analytics site token; set for production builds only. Empty means no RUM beacon (Rum.astro). */
  readonly PUBLIC_CF_BEACON_TOKEN?: string;
  /** Sentry DSN of the caltrip-frontend project. Empty means no error monitoring (components/Sentry.astro). */
  readonly PUBLIC_SENTRY_DSN?: string;
  /** "production" or "preview" from the deploy workflow; unset is "development" in dev, "production" in a build. */
  readonly PUBLIC_SENTRY_ENVIRONMENT?: string;
  /** The commit, so issues name the deploy that introduced them. */
  readonly PUBLIC_SENTRY_RELEASE?: string;
}
