// The live service for browser tests. The e2e build sets PUBLIC_LIVE_URL=http://live.test, which is not a real host:
// Playwright answers for it. `routeLive(page)` with no views answers everything with 503, so the app falls back to
// the timetable as it does with no live service. With views ("vehicles", "station/palo-alto", "trip/522", …) it
// answers /now/<topic> with the view and /sse/<topic> with one snapshot. A built site drops replays, so a view used
// here says `source: "511"`; it is test data and is never served anywhere.
import type { Page } from "@playwright/test";

export const LIVE = "http://live.test";

/** A weekday evening inside the committed timetable's dates: Tuesday, Dec 1, 2026, 5:57 PM Pacific. */
export const EVENING = new Date("2026-12-01T17:57:00-08:00");

export async function routeLive(page: Page, views: Record<string, unknown> = {}): Promise<void> {
  await page.route(`${LIVE}/**`, async (route) => {
    const path = new URL(route.request().url()).pathname;
    const sse = /^\/sse\/(.+)$/.exec(path), now = /^\/now\/(.+)$/.exec(path);
    const topic = decodeURIComponent((sse ?? now)?.[1] ?? "");
    const view = views[topic];
    if (!view) return route.fulfill({ status: 503, body: "test: no live service" });
    const headers = { "access-control-allow-origin": "*", "x-last-event-id": "1" };
    if (now) return route.fulfill({ status: 200, headers, contentType: "application/json", body: JSON.stringify(view) });
    // One snapshot; `retry` keeps the browser from reopening the stream during a test.
    return route.fulfill({ status: 200, headers: { ...headers, "cache-control": "no-cache" }, contentType: "text/event-stream", body: `retry: 600000\nid: 1\nevent: snapshot\ndata: ${JSON.stringify(view)}\n\n` });
  });
}
