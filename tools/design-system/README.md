# Design system producer

`pnpm ds:build` turns `packages/ui` into the files the Design System artifact reads, under `dist/ds/project/`: tokens, fonts, the brand book, one `bundle.js` assigning `window.Caltrain`, `bundle.css`, `index.d.ts`, and each component's guidelines and preview card. The index carries `"editing": "code"`, so the published system is read-only and this repository is the only place it changes.

The build is reproducible: run it twice with no source change and every byte under `dist/ds` is the same. Nothing reads the clock. `createdOnFiles` in `design-system.json` comes from `created-on-files.json`. `lastChange` names the last commit that touched `packages/ui` or `tools/design-system`, so uncommitted edits don't move it. `dist/ds-markers.json` (not published) holds a sha256 for each published file and one per component over its source folder, so a changed component changes only its own markers. `pnpm check` runs `--check`, which builds twice and fails, naming the files, if any byte differs.

Publishing:

1. `pnpm ds:build` from a clean checkout of `main`.
2. In a Claude Code session in the Claude desktop app, run `/design-sync` and point it at `tools/design-system/dist/ds`; the Artifact tool it publishes with exists only there, not in a terminal `claude` or on a devbox. The same tool can publish the folder to the system's URL by hand. Each publish replaces the previous files. `design-system.json` goes up as built: don't restore the marker by hand.
3. To send only what changed, keep the `ds-markers.json` from the last publish and write the paths whose hash differs.

`created-on-files.json` holds the marker of the published system. It is set to the producer's first commit (Oct 23, 2026). If the live system's `design-system.json` shows a different `createdOnFiles`, copy that value into this file once and commit it. Don't change it after that.

Rules the build enforces: every component has `README.md` and `preview.html` with a `@dsCard` marker; fonts are real files under 1 MB; the bundle contains no `</script` or `<!--`; React is taken from the page (18 on a canvas, 19 in the app), never bundled.
