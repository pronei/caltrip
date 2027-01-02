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
| `system-sacrt` | `#a1337f` | `#e08cc4` | SacRT light rail (Sacramento); Caltrip's own choice, not the agency's colour |

## Traffic ramp

The map's traffic layer draws roads slower than usual in four steps, from amber to oxblood. Each step is darker (at least 8 L* below the one before, so the ramp reads without hue) and wider than the one before, and is named in words in the key. Each is 3:1 against `canvas` and `map-road`, at least ΔE 20 from `signal` and ΔE 15 from every system colour, in both themes (`test/tokens.test.ts`). The plan's start values failed 3:1 for step 1 in Daylight and step 4 in Railroad Earth; these are the moved values.

| token | Daylight | Railroad Earth | step |
| --- | --- | --- | --- |
| `traffic-1` | `#9a7a10` | `#f6c95c` | Slower than usual (under 75% of free-flow speed) |
| `traffic-2` | `#9a4c18` | `#f49050` | Much slower (under 50%) |
| `traffic-3` | `#7a3319` | `#d47458` | Crawling (under 25%) |
| `traffic-4` | `#5e1524` | `#bf5670` | Closed |

Components stay compatible with React 18 and 19: the Design canvas mounts them on React 18, the app runs Preact through `preact/compat`, so no `use()`, `useActionState`, `useOptimistic` or ref-as-prop inside this package.
