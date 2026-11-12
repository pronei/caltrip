# Caltrip — working docs

These files are the spec. Every boxes.dev thread reads `CLAUDE.md`, then its spec here, then builds on its own branch and opens a PR to `main`.

| file | what it specifies | thread |
| --- | --- | --- |
| `kit.md` | every component of the design system: anatomy, props, states, tokens, motion, a11y | `kit` |
| `screens.md` | the screens of the app and which components they are made of | `screens` |
| `data.md` | the schedule and live-data layer, types and the fixture scenario every screen uses | `data` |
| `map.md` | the live map: three zoom tiers, tile pipeline, vehicle layer | `map` |
| `live-service.md` | the Go ingest and SSE service | `live` |
| `roadmap.md`, `roadmap/` | the current plan: six work packages, their order, the sizing rules and the owner's decisions; one brief per package | all |
| `threads.md` | the parallel plan: branch names, dependencies, merge order, and the prompt for each thread | all |

## Rules every thread follows

- One branch per thread (`thread/<name>`), one commit per milestone, one PR per work package; `pnpm build && pnpm check` green before pushing. CI runs the same.
- Kit changes ship inside the feature PR that needs them, in their own commit, limited to the components your issue says you own.
- Tokens change only in `tokens.json`. Never edit `tokens.css`.
- Design decisions already made (see `kit.md` and `screens.md`) are not reopened without a note in the PR saying why.
- Data honesty: real schedule from GTFS, live from 511, illustrative values labelled. Never invent a timetable value to fill a gap; mark it `[ILLUSTRATIVE]` and keep building.
- Unofficial: no Caltrain or agency marks anywhere.
