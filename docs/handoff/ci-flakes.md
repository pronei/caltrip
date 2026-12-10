# Handoff — `ci-flakes` thread

Written by the thread in its final PR. Scan-able, specific, with file paths. Delete at the end of the pass once the specs carry what is still true.

One package, one issue: #221 (the two CI flakes). #258 had fixed the `map-trains` half and left the `qa:browser` half with "cause not found"; both were still failing when this started (the first at 11 of 20 desktop runs on a devbox), and both are now explained, fixed and shown to hold on CI's own runner image.

## Shipped

**1. `e2e/map-trains.spec.ts` › `a device clock five minutes fast draws the same picture`** (commit `e2e: the device-clock test reads both pages…`).

- **Cause.** The map redraws its marks when the fastest has moved a pixel or two on screen and at least every `MAX_FRAME_MS` (10 s) (`baymap/trainLayers.ts` › `frameInterval`, `tick`). The test set the page's clock 20 s on and ran 200 ms of timers. Whether a page had drawn a frame at the new moment then depended on where its frame timer stood, which depends on real time since load. One page redrawn and the other not differ by what the trains did in 20 s: train `614` is 396 m from its next stop, and every failure said `Expected: < 50, Received: 396.2057…`, the same figure each time. This is a different cause from #258's heartbeat delay, which it left in place.
- **Shown.** A traced copy of the test logged train 614's `alongM` at three moments in both pages: right after `marks()`, after `setFixedTime + run(200)`, and 11 s later. The offset was right in every run (the first reading is identical in both pages); at the second reading the fast page had sometimes redrawn (46243.0) and the on-time page not (45846.8); at the third, both agreed in all 8 runs.
- **Fix.** After `setFixedTime`, `page.clock.fastForward(11_000)` (every due timer fires once, so the frame loop's wake-up is due in both pages) and then `run(page, 200)` to let those frames draw. `run(page, 11_000)` would also work but draws every frame of 11 s through software GL: a minute per desktop test, which timed out.
- **Evidence.** `--repeat-each=20 --workers=2` of the two tests named in the issue: before, 11 of 20 desktop device-clock runs failed (devbox, `main` with #258); after, 80 of 80 pass (20 each of four tests). On CI's runner image (run 48276957193, 20 runs per viewport): old spec 9 of 20 failed at 1440×900, all with 396.2057, none at 390×844; fixed spec 40 of 40 passed. The test costs about 3 s more per run on CI (10.0 min for 40 runs, 7.7 min before).

**2. `scripts/qa-browser.mjs`: `capture()`** (commit `qa:browser: a screenshot waits for its page to have a surface to copy`).

- **What the error is.** `Page.captureScreenshot` doesn't wait for the page to have something to copy. Playwright 1.65 starts this Chromium (159) with `CDPScreenshotNewSurface`, which asks the compositor for the copy at once instead of after a presented frame. A page with no surface to copy gets `Unable to capture screenshot` straight away: `RenderWidgetHostImpl::OnSnapshotFromSurfaceReceived` retries the failed copy five times in the same task and then reports an empty image. (Source read at tag `159.0.8154.6`: `page_handler.cc`, `render_widget_host_impl.cc`, `delegated_frame_host.cc`, `frame_sink_manager_impl.cc`.)
- **Why only there, and only on CI.** The scripted pass has fonts, hydration, 400 ms and axe before its screenshot. The no-script pass screenshots as soon as `load` fires, with nothing to wait on from the page: with script off `requestAnimationFrame` callbacks never run (checked). It starts the moment the scripted pass's last context closes, so it overlaps the GPU process cleaning up four WebGL `/map/` pages (Chromium's stderr shows a burst of `SharedImageManager::ProduceMemory… non-existent mailbox` there, 0 to 2 s after the pass ends) on a 2-vCPU runner (load average 8.75 at a failure, CPU pressure `some avg10` 69 to 79 %). New pages then have no surface for a while.
- **Looped on CI (run 48264578968, the old script plus instrumentation).** 14 of 60 iterations lost rows, 39 rows in all, every one 0.57 to 1.5 s after the scripted pass ended. The GPU process kept its pid (no crash or restart). Every retry worked, 0.2 to 1.6 s later.
- **Reproduced on a devbox** with `transition.mjs`-style loops (four scripted `/map/` contexts torn down, then four no-script contexts screenshot at once): unconstrained 3 of 72 failed; on one core beside two busy loops 47 of 72, 24 of 60, 26 of 60. Taking the pieces away: no map pass 0 of 60; script on in the second pass 35 of 60 (so it isn't "script off"); map pages left open 21 of 60 (teardown makes it worse, live WebGL is enough); a 2 s pause before the second pass 28 of 60 (a delay is no fix); a bounded retry on this error 0 of 60, the slowest page waiting 8.4 s.
- **Fix.** `capture()` asks again for that exact error, backing off 50 ms to 1 s, for up to 20 s (`SHOT_PATIENCE_MS`); any other error, or a page still without a surface after 20 s, fails as before. A wait is written to `report.json` (`shotAttempts`, `shotWaitedMs`) and to the row and summary lines, so it is visible when the runner gets slower, not hidden.
- **Evidence.** The real script, starved onto one core beside two busy loops (`--routes /,/plan/,/map/`): old 1 of 6 runs failed, fixed 0 of 8, two of them with waits of 1.9 to 3.0 s on the `/` row. On CI (run 48276957193): 60 iterations of the fixed script, 6 shards of 10, 0 failed (the same loop failed 14 of 60 before); 5 iterations had a screenshot wait, 0.8 to 2.5 s, which are the rows that would have failed.

**3. Docs.** `CLAUDE.md` (the `qa:browser` line says a refused screenshot is asked again), `docs/roadmap.md` (the "two CI flakes" row is gone), `docs/handoff/map-tests.md` (its two #221 passages said the `map-trains` half was done and the other had no cause).

## Stubbed or deferred

- Not shown: *what* in Chromium's pipeline is late. What is shown is the error's meaning (source), that it needs live WebGL pages and a starved CPU, that a delay doesn't clear it and asking again does, and the window's length. A page that screenshots continuously beside the new ones hid the failure (0 of 48 and 0 of 60 in two runs with such a canary, against 24 to 47 of 60 without), so a trace of the failure may need to avoid disturbing it.
- If a run ever fails with `Unable to capture screenshot … over 20000 ms`, the page never got a surface: that is not this flake.

## Deviations from the spec

None. `docs/` states no behaviour changed here.

## Known bugs and rough edges

- The device-clock test is slower by the frames it now waits for (about 3 s per run on CI; 27 s against 16 s on a loaded devbox at 1440×900).

## Noticed outside scope

- `e2e/map-badge.spec.ts` › `it grows from the dot…` timed out waiting for `[data-badge]` on runs 47685265884 and 47778547850 (6 and 7 Dec). Commit `57297fa` (7 Dec, "the badge's Depart test reads its frames before usePresence lets it go") is on `main` and reads as that fix; no failure since. Nothing opened.
- The e2e step takes 20 to 30 minutes on CI now (8 to 15 on 5 Dec, 20 to 30 seconds on 26 Nov). Every slow-runner flake gets likelier with it. Not investigated; the owner's call whether it needs an issue.
- Three PRs on 8 Dec failed on `/map/ No report from this train yet.` within 15 minutes of each other; their later runs passed. That is a regression that was fixed, not a flake.
