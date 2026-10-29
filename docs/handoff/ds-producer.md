# Handoff — `ds-producer` thread

Task 4.6 (#51), lane E. Stable Design System output.

## Shipped
- `tools/design-system/build-ds.mjs`: the build no longer reads the clock. Two `pnpm ds:build` runs with no source change give byte-identical files under `dist/ds`, `createdOnFiles` included.
  - `createdOnFiles` comes from `tools/design-system/created-on-files.json`.
  - `lastChange.at` is the date of the last commit that touched `packages/ui` or `tools/design-system`. `lastChange.via` names that commit (`pronei/caltrip@<sha>`). Uncommitted edits don't move it; the build prints a warning when the inputs are dirty. With no git history, it falls back to `createdOnFiles.at`.
  - The type-declaration walk is sorted, so `index.d.ts` doesn't depend on directory order.
- `tools/design-system/dist/ds-markers.json` (built, not published) holds a sha256 for each published file and one per component over `packages/ui/src/components/<Name>/**`. Checked: appending to `Button/preview.html` and `Button.module.css` changed only `project/components/Button/preview.html` and `components.Button`. The CSS comment is minified out, so `bundle.css` stayed the same.
- `--check` (run by `pnpm check`) builds a second time from scratch and fails if any published file differs, naming the files. Checked by injecting a random file: the check failed and named `project/noise.txt`.
- `tools/design-system/README.md`: reproducibility notes and publish steps. You no longer restore the marker by hand. To send only what changed, write the paths whose hash differs from the last publish's markers.

## Stubbed or deferred
- `created-on-files.json` is set to the producer's first commit (`851417f`, 2026-10-24T00:21:00.000Z). The live system's marker isn't recorded in the repo. It needs checking once against the published `design-system.json`: #59.

## Deviations from the spec
- None. The spec allowed either deriving markers from content or keeping existing ones by hash. Published files and components get content hashes. The two timestamps can't come from content: `createdOnFiles` is pinned, and `lastChange` comes from git.

## Known bugs and rough edges
- In a shallow clone (CI `fetch-depth: 1`), `lastChange` names the clone's only commit. Publish from a full checkout of `main`.

## Noticed outside scope
- `docs/handoff/kit.md` still says the system is "Not published yet", with no artifact URL. Covered by #59 and #48.
