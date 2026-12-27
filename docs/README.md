# Working docs

Read `CLAUDE.md`, then your issue, then only the specs it names. Where an issue disagrees with a file here, the issue and `roadmap.md` win. These files say what is true now: change them in the PR that changes the behaviour, and leave history to git.

| file | what it specifies |
| --- | --- |
| [`roadmap.md`](roadmap.md) | open packages and their order, what waits on the owner, decisions in force; briefs of open packages in `roadmap/` |
| [`screens.md`](screens.md) | what every screen shares; one file per screen in `screens/` |
| [`map.md`](map.md) | what every map task needs; systems, trains, sheet, station and lines in `map/` |
| [`kit.md`](kit.md) | what components share, the motion runtime; each component's spec is its own `README.md` |
| [`data.md`](data.md) | sources, provenance, queries; scenario, places and network in `data/` |
| [`live-service.md`](live-service.md) | the live service's rules and reasons; its API is in `services/live/README.md` |
| [`facts.md`](facts.md) | claims that don't come from a feed, with sources |
| [`adr/`](adr/) | decisions with their comparisons, kept as written |
| [`design/`](design/README.md) | exported Claude Design canvases |
| [`handoff/`](handoff/README.md) | one file per package still being reviewed |

## Rules

- Tokens change only in `tokens.json`; never edit `tokens.css`.
- A design decision written in a spec isn't reopened without a note in the PR saying why.
- Copy: times are "6:20 PM", never "around 6:20"; delays are "+4 min" and what they mean for the rider.
- Real published times stay real. Illustrative values are labelled in code and on screen.
