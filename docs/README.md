# Caltrip — working docs

These files are the spec. Every boxes.dev thread reads `CLAUDE.md`, then its spec here, then builds on its own branch and opens a PR to `main`.

| file | what it specifies | thread |
| --- | --- | --- |
| `kit.md` | every component of the design system: anatomy, props, states, tokens, motion, a11y | `kit` |
| `screens.md` | the screens of the app and which components they are made of | `screens` |
| `data.md` | the schedule and live-data layer, types and the fixture scenario every screen uses | `data` |
| `map.md` | the live map: three zoom tiers, tile pipeline, vehicle layer | `map` |
| `live-service.md` | the Go ingest and SSE service | `live` |
| `threads.md` | the parallel plan: branch names, dependencies, merge order, and the prompt for each thread | all |

## Rules every thread follows

- One branch per thread (`thread/<name>`), small commits, one PR per milestone; `pnpm build && pnpm check` green before pushing. CI runs the same.
- Change `packages/ui` only from the `kit` thread until its first PR merges; other threads consume the kit, they don't edit it. After the merge, kit changes go through a PR labelled `kit`.
- Tokens change only in `tokens.json`. Never edit `tokens.css`.
- Design decisions already made (see `kit.md` and `screens.md`) are not reopened without a note in the PR saying why.
- Data honesty: real schedule from GTFS, live from 511, illustrative values labelled. Never invent a timetable value to fill a gap; mark it `[ILLUSTRATIVE]` and keep building.
- Unofficial: no Caltrain or agency marks anywhere.
