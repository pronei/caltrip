/**
 * Sentry in the browser: errors, traces and console warnings and errors as logs. Loaded only by
 * components/Sentry.astro, through import() on the first error or 10 s after `load`, so it stays out of the
 * first-script budget (ADR 0002) and out of Lighthouse's load window. No Session Replay.
 */
import { browserTracingIntegration, captureException, consoleLoggingIntegration, init } from "@sentry/browser";

declare global {
  interface Window {
    /** Errors thrown before this module loaded, collected by the inline script in Sentry.astro. */
    __ctSentryQueue?: unknown[];
  }
}

// lib/mode's LIVE_URL, restated rather than imported: importing it here gave mode.ts a chunk of its own, one more
// request in front of every island's hydration (and of LCP where an island renders it).
const LIVE_URL: string =
  import.meta.env.PUBLIC_SCENARIO === "1" ? "" : import.meta.env.PUBLIC_LIVE_URL || (import.meta.env.DEV ? "http://localhost:8787" : "");

export function start(dsn: string): void {
  const environment = import.meta.env.PUBLIC_SENTRY_ENVIRONMENT || (import.meta.env.DEV ? "development" : "production");
  init({
    dsn,
    environment,
    release: import.meta.env.PUBLIC_SENTRY_RELEASE || undefined,
    integrations: [browserTracingIntegration(), consoleLoggingIntegration({ levels: ["warn", "error"] })],
    // The browser's own rejection when it skips a page transition, and a link scanner's injected error: the same
    // pattern as the queue in components/Sentry.astro, which says why. Keep the two in step.
    ignoreErrors: [/view ?transition|Transition was (aborted|skipped)|Object Not Found Matching Id/i],
    // Every trace locally and on previews, one in ten in production.
    tracesSampleRate: environment === "production" ? 0.1 : 1.0,
    // Continue traces into services/live (its CORS allows sentry-trace and baggage). EventSource sends no headers,
    // so this covers the /now snapshots fetched after the SDK starts (the first ones, during load, go without).
    tracePropagationTargets: LIVE_URL ? [LIVE_URL] : [],
  });
  const queued = window.__ctSentryQueue ?? [];
  delete window.__ctSentryQueue;
  for (const error of queued) captureException(error);
}
