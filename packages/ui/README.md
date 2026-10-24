# @caltrip/ui

Tokens, base styles and React components for Caltrip. This package is the source of truth: `tools/design-system` publishes it to the Design System artifact, and `apps/web` imports it directly.

- `src/tokens/tokens.json` — every colour (two themes), text style, spacing step, radius and shadow, each with a usage note. Edit this, then `pnpm tokens`.
- `src/tokens/tokens.css` — generated. `--ct-*` custom properties plus one `.ct-text-*` class per text style.
- `src/base.css` — page basics.
- `src/components/<Name>/` — `Name.tsx`, `Name.module.css`, `README.md` (guidelines; first sentence is the summary), `preview.html` (first line `<!-- @dsCard group="…" height=N -->`, mounts `window.Caltrain.Name`).

Components stay compatible with React 18 and 19: the Design canvas mounts them on React 18, the app runs React 19, so no `use()`, `useActionState`, `useOptimistic` or ref-as-prop inside this package.
