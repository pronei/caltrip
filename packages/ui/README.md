# @caltrip/ui

Tokens, base styles and React components for Caltrip. This package is the source of truth: `tools/design-system` publishes it to the Design System artifact, and `apps/web` imports it directly.

- `src/tokens/tokens.json` — every colour (two themes), text style, spacing step, radius and shadow, each with a usage note. Edit this, then `pnpm tokens`.
- `src/tokens/tokens.css` — generated. `--ct-*` custom properties plus one `.ct-text-*` class per text style.
- `src/base.css` — page basics.
- `src/components/<Name>/` — `Name.tsx`, `Name.module.css`, `README.md` (guidelines; first sentence is the summary), `preview.html` (first line `<!-- @dsCard group="…" height=N -->`, mounts `window.Caltrain.Name`).

## System colours

The map draws each transit system in one colour while more than one is switched on (with one system on, its lines take the agency's own colours). Each is 3:1 against `canvas` and `water` in both themes (`test/tokens.test.ts`), and the system is always named beside it. Caltrain is `ink`.

| token | Daylight | Railroad Earth | for |
| --- | --- | --- | --- |
| `system-bart` | `#1e6fd9` | `#6fa8ff` | BART |
| `system-vta` | `#6d4bc3` | `#a68bf0` | VTA light rail |
| `system-muni` | `#a8650a` | `#e0a040` | Muni Metro |
| `system-ferry` | `#124e78` | `#8fc1e3` | Ferries, always dashed |
| `system-rail` | `#2f7a52` | `#7fc79a` | Regional rail (ACE, Capitol Corridor) |

Components stay compatible with React 18 and 19: the Design canvas mounts them on React 18, the app runs React 19, so no `use()`, `useActionState`, `useOptimistic` or ref-as-prop inside this package.
