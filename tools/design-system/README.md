# Design system producer

`pnpm ds:build` turns `packages/ui` into the files the Design System artifact reads, under `dist/ds/project/`: tokens, fonts, the brand book, one `bundle.js` assigning `window.Caltrain`, `bundle.css`, `index.d.ts`, and each component's guidelines and preview card. The index carries `"editing": "code"`, so the published system is read-only and this repository is the only place it changes.

Publishing: on the box, run `/design-sync` in Claude Code and point it at `tools/design-system/dist/ds`; from a Claude session, the Artifact tool publishes the same folder to the system's URL. Each publish replaces the previous files.

Rules the build enforces: every component has `README.md` and `preview.html` with a `@dsCard` marker; fonts are real files under 1 MB; the bundle contains no `</script` or `<!--`; React is taken from the page (18 on a canvas, 19 in the app), never bundled.
