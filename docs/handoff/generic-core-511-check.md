# Brief for a devbox thread: the 511 same-bytes check on `data/generic-core`

You are one thread finishing a package that is already built. The branch `data/generic-core` gives `@caltrip/data` one generic model and rebuilds Caltrain's parser and the Bay network builder's system list on it. Its rule is that no generated file changes by a byte. It was built on a laptop with no 511 key and Node 24.23, so two things were never run: the comparison on the real 511 feeds, and anything on Node 26. You run both. Read [`generic-core.md`](generic-core.md) first (all of it), then `CLAUDE.md` › Runtime and commands.

**This is not a new package.** Do not branch from `main`. Work on `data/generic-core` itself:

```bash
git fetch origin
git switch data/generic-core
pnpm install --frozen-lockfile
```

## The 511 budget

The whole check spends **two** 511 requests (Caltrain's feed and the regional feed), once. Every devbox shares 60 an hour.

- Run each downloading command below exactly once. If one fails, read the error before running anything again.
- After the two downloads, every later command takes the cached zips by path (`--zip <path>`, `--gtfs-rg=<path>`, `--gtfs-bart=<path>`), so re-runs cost nothing. Never run `gtfs`, `corridor` or `network` again without those.
- `gtfs` takes `--zip <path>` with a space. `--zip=<path>` is refused.
- Never print the key or a 511 URL, and don't export the key or start `pnpm live:dev` with it.

## Milestones

1. **Node 26 first, no network.** `node --version` says 26. Run `pnpm --filter @caltrip/data check`, `pnpm --filter @caltrip/map-tools check`, then `pnpm verify`. Expected: 292 tests in data, 49 in the map tools, verify green. Two tests start a script as a child process under Node's `--permission` flags (`packages/data/test/system.test.ts`, `gtfs-script.test.ts`); they have only been seen passing on Node 24. A failure here is a finding: fix it on the branch if it is the test's flags, and say what changed.

2. **The comparison.** Follow [`generic-core.md`](generic-core.md) › "Not done: the same-bytes comparison on the real 511 feeds" exactly: download the three zips, add the worktree at `3db680f` (the first commit, which holds the old code and the goldens), build both trees from the same zips and the same `<day>`, and compare. Expected: `caltrain.json` differs only in `fetchedAt`; `diff -r` of the two `--out` folders, of `apps/web/dist/schedule` and of `apps/web/dist/map/*.json` prints nothing. Keep each command and its output.

3. **If anything differs or fails,** it is one of two things.
   - The new tree's `gtfs` stops with a message. The handoff's table "When the Caltrain refresh fails" says what each means. That is the new parser refusing something the old one accepted or got wrong: say which row, show the feed's rows that caused it (no key, no URL), and decide with the table whether the feed or the code is at fault.
   - The outputs differ. Find the first differing key. The refactor is wrong until shown otherwise: fix the code inside this package's paths (`packages/data/src/core`, `packages/data/src/gtfs`, `packages/data/scripts`, `tools/map/lib`), add a test that fails before the fix, and never update a golden under `packages/data/test/golden`, `packages/data/test/__snapshots__/golden.test.ts.snap` or `tools/map/test/golden`. Re-run the comparison from the cached zips.
   - If the cause needs a decision that is the owner's (the handoff's "Decisions for the owner"), stop and say so in this thread. Do not guess.

4. **Clean up.** `git checkout -- packages/data/generated apps/web/public/places apps/web/src/map/data`, `git worktree remove /tmp/caltrip-before`. `git status --short` is empty apart from your own edits. Nothing generated and no zip is committed.

5. **Write it down.** In [`generic-core.md`](generic-core.md): replace the section "Not done: the same-bytes comparison on the real 511 feeds" with "The same-bytes comparison on the real 511 feeds", giving the day, the feed versions, the commands and their results; change "How it was verified" to say what ran on Node 26; in "Decisions for the owner" item 3, say whether the real feed passes the view's checks today. Delete this file (`docs/handoff/generic-core-511-check.md`). Commit as `docs: the 511 comparison and the Node 26 run for the generic core`, any code fix in its own commit before it, and push to `data/generic-core`.

6. **Open the PR, only if milestones 1 and 2 passed** (no difference, verify green on Node 26), with or without a fix from milestone 3: `gh pr create --base main --head data/generic-core`, title `data: a generic core; Caltrain read through a view`, body from `.github/pull_request_template.md` filled in from the handoff (what changed, how it was verified, what is illustrative, the decisions for the owner). It closes no issue and adds no workflow; the one workflow change is a path filter in `tiles.yml`, with nothing to run after merging. Then follow `CLAUDE.md` › Shipping a work package for the preview, CodeRabbit and follow-ups. If the comparison did not pass and you could not fix it, open no PR: leave the branch pushed with your findings in the handoff and report here.

## Out of bounds

- No other 511 request, no loop, no retry without reading the error.
- No edit under `services/live`, `packages/ui`, `apps/web/src` or `packages/data/generated`.
- No merge. The owner merges.
