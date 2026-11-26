# Caltrip — working docs

**The current plan is [`roadmap.md`](roadmap.md)**: six work packages (#67 to #72, tracked in #34), their order, the sizing rules and the owner's decisions. Each package's issue is its whole brief. Where an issue disagrees with this file or `threads.md`, the issue and `roadmap.md` win.

The other files here are the spec. Every boxes.dev thread reads `CLAUDE.md`, then its issue, then the specs the issue names. It builds on its own branch and opens one PR to `main`.

| file | what it specifies | thread |
| --- | --- | --- |
| `kit.md` | every component of the design system: anatomy, props, states, tokens, motion, a11y | `kit` |
| `screens.md` | the screens of the app and which components they are made of | `screens` |
| `data.md` | the schedule and live-data layer, types and the fixture scenario every screen uses | `data` |
| `map.md` | the live map: a free map of the Bay, shortcuts and the snap, systems, picking a train, tile pipeline | `map` |
| `live-service.md` | the Go ingest and SSE service | `live` |
| `roadmap.md`, `roadmap/` | the current plan: six work packages, their order, the sizing rules and the owner's decisions; one brief per package | all |
| `threads.md` | Pass 1 and Pass 3 thread plans, kept for reference; package briefs cite its Pass 3 acceptance lists | all |
| `handoff/` | one file per thread from `handoff/TEMPLATE.md`: what shipped, what is stubbed, deviations, for the next pass | all |

## Rules every thread follows

- One branch per thread (`thread/<name>`), one commit per milestone, one PR per work package; `pnpm build && pnpm check` green before pushing. CI runs the same.
- Kit changes ship inside the feature PR that needs them, in their own commit, limited to the components your issue says you own.
- Tokens change only in `tokens.json`. Never edit `tokens.css`.
- Design decisions already made (see `kit.md` and `screens.md`) are not reopened without a note in the PR saying why.
- Data honesty: real schedule from GTFS, live from 511, illustrative values labelled. Never invent a timetable value to fill a gap; mark it `[ILLUSTRATIVE]` and keep building.
- Unofficial: no Caltrain or agency marks anywhere.
