# Remind me

A reminder that rings before a train leaves: a real browser notification sent by Web Push from the live service, so it rings with the site closed. Planned 2026-12-27.

## Decided by the owner
- Web Push from the live service, not a page-only notification. No account; the push subscription is the identity.
- The lead time is generic: every reminder carries its own operator, trip, stop, scheduled departure and lead. Nothing assumes Caltrain or 10 minutes. The page has one default lead (10) in one place and room for a default per operator.
- The button is refined in this repo, following the kit's rules and motion grammar, not on a Claude Design canvas.

## Calls made while planning (the owner can overrule each)
- One package, one PR: kit, service and app together, as CLAUDE.md asks of a vertical slice.
- `site.webmanifest` keeps `"display": "browser"`. The page asks the browser what it can do (`PushManager`), so an iPhone gets the reminder wherever iOS gives a Home Screen site push, and the calendar file everywhere else. Changing `display` to `standalone` is the owner's call: it removes the browser's own bars on every page.
- Reminders are kept in the history bucket under `push/`. Until the four `R2_*` secrets are set they live in memory and a restart loses them.
- The rider can change the lead (5, 10, 15, 20, 30 min); the choice is remembered.
- Ride's "two stops out" stays as it is. It follows a train's position with the page open, not a clock time before a departure.

## 1. Design

**Model** (generic: no operator or lead assumed anywhere)
```
Reminder { id, kind:"depart", operator, trip, stop, scheduledAt (RFC 3339), leadMinutes (1..120),
           endpoint, p256dh, auth, createdAt }
```
`id` = first 22 base64url chars of sha256(endpoint, kind, operator, trip, stop, scheduledAt). It is unguessable without the endpoint, so it doubles as the delete capability.

Operators sit behind a registry; v1 registers `caltrain` only, others answer 422.
```go
type Operator interface {
  Resolve(trip, stop string, scheduledAt time.Time) (Names, error) // checks the timetable; Names{Trip:"Train 526", Stop:"San Francisco", Path:"/"}
  Live(trip, stop string, scheduledAt time.Time) (Live, bool)      // Live{ExpectedAt *time.Time; Cancelled bool; AsOf time.Time; Source string}
}
```
The server writes all notification text itself and rejects a `scheduledAt` the timetable doesn't have, so no client text or invented time is ever pushed.

**HTTP API** (errors are `{"error":"<code>"}`)

| Route | Success | Failures |
|---|---|---|
| `GET /push/key` | 200 `{"key":"<base64url, 65-byte P-256 point>"}`, `max-age=300` | 503 `push-off` |
| `POST /reminders` | 201 new, 200 same id (lead updated): `{"id","fireAt","basis":"live"\|"timetable","expiresAt"}` | 400 `bad-request`; 403 `origin`; 409 `too-many`; 413; 415; 422 `operator` `unknown-trip` `mismatch` `lead` `past` `too-far` `endpoint-host`; 429 + `Retry-After`; 503 `push-off` `full` |
| `DELETE /reminders/{id}` | 204, also when absent | 429 |

POST body:
```json
{"subscription":{"endpoint":"https://…","keys":{"p256dh":"…","auth":"…"}},
 "kind":"depart","operator":"caltrain","trip":"526","stop":"san-francisco",
 "scheduledAt":"2026-12-28T18:20:00-08:00","leadMinutes":10}
```
- **CORS:** add `POST, DELETE` to methods and `Content-Type` to headers. Writes require an `Origin` in `ALLOWED_ORIGINS`.
- **Abuse limits:**
  - Body at most 4 KB.
  - Endpoint must be https on a known push host (`fcm.googleapis.com`, `updates.push.services.mozilla.com`, `*.push.apple.com`, `*.notify.windows.com`; `PUSH_HOSTS` extends). Without this the service would POST to any URL.
  - 4 pending per endpoint, 5,000 in all, 10 writes a minute per `Fly-Client-IP`.
  - `scheduledAt` at most 7 days ahead.

**Store and expiry**
- One object, `push/reminders.json` (`{"v":1,"reminders":[…]}`), in the existing history bucket through the same two-method Get/Put store. No new R2 secret.
- Read on start, never written before it has been read, rewritten about 2 s after a change and once on shutdown.
- Replay keeps it in memory only.
- A reminder is deleted when sent, cancelled, at `scheduledAt` + 15 min, or with every other reminder of an endpoint that answers 404 or 410. Nothing is kept after sending.

**Sender**
- The poller hands each merged state over in `mergeAndPublish`, as it does `history.Observe`. No 511 request is added.
- Every 15 s on the poller's clock: `depart` = `Live.ExpectedAt` when the operator has a fresh copy whose stop `ScheduledAt` equals the reminder's, else `scheduledAt`. Send when now is at or past `depart − lead`.
- A cancelled trip sends once, from `scheduledAt − max(lead, 60 min)`.
- Push headers: `TTL` = seconds to `depart` + 2 min, `Urgency: high`, `Topic: <id>`.
- Responses: 404/410 delete the endpoint's reminders; 429/5xx retry next tick; 401/403 log an error and keep them (a bad key must not wipe the store).

**Payload** (the worker shows it verbatim): `{"v":1,"id","title","body","tag":"caltrip-r-<id>","url":"/"}`

| Case | Title | Body |
|---|---|---|
| Live | `Train 526 leaves at 6:24 PM` | `In about 10 min from San Francisco, 4 min late. Live from 511 at 6:13 PM.` |
| Timetable | same with the timetable time | `… Timetable time: no live times right now.` |
| Replay | same | adds `Replayed 511 recording (illustrative).` |
| Cancelled | `Train 526 is cancelled` | `The 6:20 PM from San Francisco. From 511 at 6:02 PM.` |

An absolute time in the title survives late delivery.

**VAPID key:** fetched from `GET /push/key`. I found no reason for a build variable: fetching allows rotation without a site deploy and works on Pages previews.

**Service worker**
- `push`: parse, always `showNotification(title, {body, tag, icon:"/icon-192.png", data:{url,id}})` (a silent push costs the Safari subscription), then post `{type:"caltrip-reminder-fired", id}` to window clients.
- `notificationclick`: close, focus a same-origin window and navigate it, else `clients.openWindow`. The url must be same-origin, else `/`.

**Permission flow**
- Call `Notification.requestPermission()` synchronously in the click, before any `await` (Safari and Firefox need the gesture). Then fetch the key, `pushManager.subscribe({userVisibleOnly:true, applicationServerKey})`, POST.
- A subscription made with another key is unsubscribed and remade.
- Chrome, Edge, Firefox, and Safari on macOS 16.1+ work in a tab.
- iPhone and iPad: `PushManager` exists only in the Home Screen app. iOS without `PushManager` gives `unavailable`.
- `denied` gives `blocked`. A dismissed prompt returns to rest. Firefox private windows give `unavailable`.

**.ics fallback:** built in the page as a Blob behind `<a download="caltrip-train-526.ics">`. One VEVENT at `scheduledAt`, `VALARM TRIGGER:-PT<lead>M`, and a description saying it is the timetable time and doesn't follow delays.

**Privacy:** stored are the endpoint, its two keys, operator, trip, stop, time and lead, for at most 7 days 15 min. No IP, no account. Logs and `/healthz` carry counts and an 8-hex endpoint hash only.

**Failure cases**
- Service down or 5xx: `failed`, offers retry and the calendar file.
- Offline: `offline`, not pressable.
- `past`: "It leaves in 6 min, too soon for a 10 min reminder", with the leads that still fit.
- Subscription expired: next visit finds a different endpoint and re-posts pending reminders.

**Ride's "two stops out": leave as is.** It triggers on train position, not on a clock time before a departure, and only matters with the page open. `kind` leaves room for an `approach` kind later.

## 2. Go side
- **Standard library only.** `crypto/ecdh`, `crypto/hkdf`, `crypto/aes` + GCM and `crypto/ecdsa` cover RFC 8291 and the RFC 8292 ES256 token in about 200 lines. It matches the hand-signed R2 precedent. A library would add a JWT package and `x/crypto`.
- **Secrets:** `VAPID_PUBLIC_KEY` (base64url of the 65-byte point) and `VAPID_PRIVATE_KEY` (base64url of the 32-byte scalar). `VAPID_SUBJECT = "https://caltrip.pages.dev"` goes in `fly.toml` `[env]`; it is not secret.
- **Setting them:** `services/live/scripts/set-push-secrets.sh` runs a new `cmd/vapidgen`, which refuses a terminal on stdout, piped into `fly secrets import`. Nothing is printed or written.
- **No key:** production runs with push off (503, `/healthz` `"push":{"on":false,"why":…}`). Replay makes an in-memory pair for the run, so `pnpm live:dev` can send a real push from localhost. Tests inject a generated pair and an `httptest` push service.

## 3. Kit component
`packages/ui/src/components/RemindButton/`, controlled; the state machine's transitions live in the app.
```ts
type RemindState = "rest" | "asking" | "saving" | "set" | "blocked" | "unavailable" | "offline" | "failed";
type RemindButtonProps = { state: RemindState; at?: string /* "HH:MM" it rings */; onPress: () => void; className?: string };
type RemindNoteProps = { state: RemindState; lead: number; leads?: number[]; onLeadChange?: (m: number) => void;
  help?: ReactNode; calendarHref?: string; calendarDownload?: string; onRetry?: () => void; className?: string };
```
- `RemindButton` is the kit `Button` (secondary, 48px) with `aria-pressed` when set and `aria-disabled` while asking, saving or offline.
- Labels: "Remind me", "Allow notifications…", "Setting…", "Reminder · 6:10 PM" (time in `--ct-font-mono`), "Notifications are off", "Can't remind here", "Offline", "Couldn't set it". All share one grid cell, so the button never changes width.
- No spinner: only Signal and the shimmer may loop.
- `RemindNote` is a full-width `role="status"` row under the actions: the help sentence, the calendar link (`download` icon), and when set "Rings 10 min before it leaves" plus a Change disclosure of five native radios (44px pills).
- `SavedTrip` gains `remind?: { button: RemindButtonProps; note?: RemindNoteProps }`. `onRemind` and `reminded` stay, marked deprecated, until milestone 11.

**Motion**
- Press: the existing 1px, plus ground and border rolling at `--ct-dur-roll`.
- New in `motion.css`:
  - `@keyframes ct-swing { from { transform: rotate(var(--ct-swing-from, -18deg)); } to { transform: none; } }`
  - `.ct-swing { transform-origin: 50% 15%; animation: ct-swing var(--ct-dur-stop) var(--ct-ease-arrive); }`
  - `.ct-signal-once { animation: ct-signal var(--ct-dur-signal) var(--ct-ease-arrive) 1 both; }` (reuses `ct-signal`; a ring on the glyph, `--ct-signal-scale: 2`)
  - Both added to the reduced-motion list.
- Label out: `.ct-depart` with `--ct-from-y: calc(-1 * var(--ct-travel-2))`. Time in: `.ct-arrive-solid` from 8px. A lead change moves the time with `useRoll`.
- Nothing animates on mount. `tick("land")` on set (already 10 ms and guarded).

**Tests** (`packages/ui/test/remindbutton.test.tsx`): each state's label and ARIA, no `onPress` while busy, the motion classes on rest to set and not on mount, radios named, calendar link is a real `<a download>`. Also README, `preview.html` (every state, both themes, group "Actions"), `index.ts`, `docs/kit.md`.

## 4. App wiring
- `packages/data/src/live/reminders.ts` (+ export `./live/reminders`): the contract types and `fetchPushKey`, `putReminder`, `deleteReminder` with injectable `fetch`.
- `apps/web/src/lib/remind.ts`, a lazy chunk: `DEFAULT_LEAD = 10`, `LEAD_BY_OPERATOR = {}`, `LEADS = [5,10,15,20,30]`, support detection, storage (`caltrip.reminders`, `caltrip.remind.lead`; removes old `caltrip.remind.<train>` keys), the ICS builder and the press flow.
- `apps/web/src/islands/useReminder.ts`, small and static: initial state from storage and `Notification.permission`, `import("../lib/remind")` on press, listens for `caltrip-reminder-fired`, returns to rest at `scheduledAt`.
- `SavedTripIsland.tsx` passes `remind`, built from `hero.departsAt`, `pair.from` and `t.train`, and mounts `Toast` ("Reminder set for 6:10 PM", Undo deletes). `lib/hero.ts` omits `remind`.
- `sw.js.ts` gets the two handlers with a top-level `showReminder(d)`.
- **Budget:** only RemindButton, the hook and Toast join Now's first script, an estimated 3 to 4 KB against about 10 KB of room. `script-size.mjs --check` proves it.
- **Vitest:** `remind.test.ts` (states, ICS text, lead memory, blocked storage), `sw-push.test.ts` in the `sw-deploy.test.ts` style, `load-failures.test.tsx` updated.
- **Playwright `remind.spec.ts`, two `@core` tests:**
  1. Granted. `grantPermissions(["notifications"])`, an init script replaces `PushManager.prototype.subscribe` and `getSubscription` with a stub, and `live.test` routes assert the exact POST body. The push is delivered to the real worker with CDP `ServiceWorker.deliverPushMessage`, then `registration.getNotifications()` and the button back at rest are asserted. Only the push transport is faked, and the test says so.
  2. Denied: the blocked note, and the downloaded file holds `TRIGGER:-PT10M`.
- **Go tests:** the RFC 8291 Appendix A vector, token verification, every status code, restart with the same fake store, sender on a fake clock (live, stale, cancelled, 410, 5xx, expiry), no-key mode.

## 5. Milestones and briefs
1. live: `internal/webpush`
2. live: `internal/reminders`
3. live: routes, CORS, healthz, `main.go`, `fly.toml`, script, docs
4. ui: `motion.css` additions
5. ui: RemindButton
6. ui: SavedTrip `remind`
7. data: reminders client
8. web: `lib/remind.ts`
9. web: worker handlers
10. web: island wiring, manifest, e2e, `docs/screens/now.md`
11. cleanup: remove `onRemind`/`reminded`, handoff doc (coordinator, after the three land)

| Brief | Owns | Done when | Proof |
|---|---|---|---|
| A kit (4 to 6) | `packages/ui/**`, `docs/kit.md` | Every state in preview, both themes; tests green | `pnpm --filter @caltrip/ui check`, `pnpm ds:build` |
| B Go (1 to 3) | `services/live/**`, `docs/live-service.md` | Replay sends a real push to a localhost subscription; reminders survive a restart on the fake store | `pnpm live:test` |
| C app (7 to 10) | `apps/web/**`, `packages/data/src/live/reminders.ts`, `packages/data/package.json`, `docs/screens/now.md` | Both `@core` tests pass; budget holds | `pnpm verify`, `pnpm e2e remind` |

The contract is the model, API table, payload, worker message and prop types above. C's milestones 7 to 9 need neither A nor B; milestone 10 needs A on the branch.

## 6. Risks and owner's calls
1. **Manifest `display`.** iPhone push needs Home Screen web app mode, which before iOS 26 needs `standalone`. That removes browser chrome on every page (map pages have no header or tab bar), and the installed app has its own storage, so the saved trip doesn't carry over. Needs a decision and a check on a real iPhone; my iOS 26 knowledge here is unverified.
2. **One PR or two.** CLAUDE.md says a kit addition ships in the same PR as its screen. I recommend B as its own PR first (it deploys alone and the site ignores it), then A and C together.
3. **VAPID rotation** kills every subscription. Treat the pair as permanent.
4. **Same bucket** for reminders (prefix `push/`) or a new one. I recommend the same: no new secret.
5. **Unproven mechanics.** The `.ics` Blob download on iOS Safari and CDP `deliverPushMessage` in headless Chromium are both untested here. Fallbacks: a `GET` route on the service for the file, and calling the worker's `showReminder` through `worker.evaluate`.
6. **Deploy gap.** A deploy within about 2 s of a new reminder can lose it.
7. **Later delays.** A delay that grows after the notification is sent is not followed up.
