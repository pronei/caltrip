# Handoff — `remind-me` thread

The app's half (docs/roadmap/remind-me.md, milestones 7 to 10). The kit's pictures and the Now page's (`now-*`) are in `docs/handoff/remind-me/`.

## Shipped
- `packages/data/src/live/reminders.ts` (`@caltrip/data/live/reminders`): the contract's types, and the client for `GET /push/key`, `POST /reminders` and `DELETE /reminders/{id}`, with a typed result for each error.
- `apps/web/src/islands/useReminder.ts`: the button's state from this device's list and what the browser allows. In Now's first script.
- `apps/web/src/lib/remind.ts`: permission, subscription, post, undo, lead, re-post and the calendar file. A lazy chunk. The defaults are its three constants (`DEFAULT_LEAD`, `LEAD_BY_OPERATOR`, `LEADS`).
- `apps/web/src/pages/sw.js.ts`: `push` and `notificationclick`, through `showReminder(d)`.
- `apps/web/src/islands/SavedTripIsland.tsx`: `remind` for the hero's departure, and the Toast. `lib/hero.ts` gives the departure as `scheduledAt`.
- Tests: `packages/data/test/live-reminders.test.ts`, `apps/web/src/lib/remind.test.ts`, `apps/web/test/sw-push.test.ts`, `apps/web/e2e/remind.spec.ts`.

## Stubbed or deferred
- In `remind.spec.ts` the push subscription and the live service are stand-ins. The page, the permission, the built worker and the notification are real; the push itself is delivered with CDP `ServiceWorker.deliverPushMessage`.
- `SavedTrip`'s deprecated `onRemind` and `reminded` are unused by the app and still in the kit (milestone 11).
- `site.webmanifest` keeps `"display": "browser"`; whether an iPhone's Home Screen site gets reminders is the owner's call and needs a real phone.

## Deviations from the spec
- "Load `lib/remind` on press": it also loads on arrival when a reminder is pending, to check that the browser still has the subscription it was posted with.
- The hook asks for permission itself, in the tap, and passes the answer to `lib/remind.ts`: the lazy import would otherwise come before the prompt.
- Support detection and the device's list are in `useReminder.ts`, not `lib/remind.ts`, because both halves need them.
- A build without a live service, the scenario included, says "Can't remind here" and offers the calendar file.
- `remind.spec.ts` runs on `channel: "chromium"`: Playwright's headless shell answers "denied" for notifications whatever is granted. `playwright install chromium` brings both.

## Known bugs and rough edges
- The ring time on the button is the service's answer from when the reminder was set. A delay reported later moves the reminder but not that figure. The button stays set, and can remove the reminder, until the worker says it rang or 15 minutes after the timetable's departure, when the service drops it; a reminder that rang with no page open still reads as set until then.
- On a cancelled train the button is inert but not `aria-disabled`: the kit does that only for asking, saving and offline. The same goes for pressing again while "Allow notifications…" shows, which the kit doesn't pass on; the page gives the button back after 20 s instead.
- A picked lead is marked once the service has taken it, not on the tap.

## Noticed outside scope
None.
