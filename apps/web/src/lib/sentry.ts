/**
 * Sentry in the browser: errors, traces and console warnings and errors as logs. Loaded only by
 * components/Sentry.astro, through import() on the first error or 10 s after `load`, so it stays out of the
 * 70 KB budget (ADR 0002) and out of Lighthouse's load window. No Session Replay.
 */
import { browserTracingIntegration, captureException, consoleLoggingIntegration, init } from "@sentry/browser";
import { LIVE_URL } from "./mode";

declare global {
  interface Window {
    /** Errors thrown before this module loaded, collected by the inline script in Sentry.astro. */
    __ctSentryQueue?: unknown[];
  }
}

export function start(dsn: string): void {
  const environment = import.meta.env.PUBLIC_SENTRY_ENVIRONMENT || (import.meta.env.DEV ? "development" : "production");
  init({
    dsn,
    environment,
    release: import.meta.env.PUBLIC_SENTRY_RELEASE || undefined,
    integrations: [browserTracingIntegration(), consoleLoggingIntegration({ levels: ["warn", "error"] })],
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
