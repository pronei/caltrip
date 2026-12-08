# Handoff — `map/muni-refine`

> The platform "twin" described below was removed by `data/network-ids` (#225): the network build now makes one station of a stop's two platforms. See [network-ids.md](network-ids.md).

Three things the owner asked for after looking at Muni Metro on its own: a stop's mark on its own line, fewer stops when zoomed out, and the system's stations listed in the pane. All three are built for any system that is the only one on, not for Muni by name. Screenshots are in [`muni-refine/`](muni-refine/), from `e2e/map-stops.spec.ts` with `STOPS_SHOTS` on the e2e build (fixture trains, the committed dev tiles); each is axe-clean (WCAG 2.2 A/AA) with Archivo loaded.

## Shipped

- **Stops on their own lines, `baymap/soloStops.ts`, `style.ts`, `controller.ts`.**
  - With one system on, its lines sit side by side, but every stop was still drawn on the middle of them, up to 12.5 px from its line (the T's stops, most visibly).
  - Now a station is one dot on each line that stops there, at that line's own point for the stop.
  - Each dot is a piece of its line about a pixel long, in two line layers (`solo-stop-casing`, `solo-stops`) with the lines' own `line-offset`. The map therefore keeps the dot on its line through zooming, turning, the near band's step and the parting Glide. The controller re-pushes the pieces each half level of zoom so they stay round.
  - Dots on neighbouring lines touch into one bar, which is how a station where lines meet reads.
  - A station's name hangs from the middle of its dots (`namePlace`).
- **The data each station needs, `baymap/server.ts` › `pageNetworkFrom`** (all from `network.json`, nothing typed by hand):
  - `PageLine.stops`: the line's stops as indexes into the stations.
  - `PageStation.on`: the lines that stop there and the metres along each.
  - `PageStation.change`: the other systems to change to (`changesOf`, the network builder's own rule for a place to change, read both ways round).
  - `PageStation.twin` and `PageNetwork.spacing`, below.
  - `/map/network.json` goes from 17.7 to 21.4 KB gzip (budget 150).
- **A stop's two platforms are one mark, with its system on alone.**
  - 31 Muni "stations" are the other direction's platform of a stop and are in no line's stop list (#225).
  - Each is put on the lines within 60 m. Where one of those lines lists a stop within 120 m along, the platform is that stop's `twin` and isn't drawn or named on its own: 26 of the 31.
  - With several systems on, nothing changes.
- **Fewer stops zoomed out, `baymap/labels.ts` › `soloRow`.**
  - Before, a system on alone took Caltrain's row, so Muni alone drew all 145 stations at its opening zoom.
  - Now rank 0 (places to change, line ends, where lines part) shows always; rank 1 from the zoom where the system's usual stop spacing is 24 px on screen; rank 2 from 40 px; names from 40 and 80 px.
  - Spacing is the median gap between stops that follow each other on a line (`spacingOf`): Muni 431 m, VTA 948 m, BART 2.9 km.

  | System alone | Rank 1 marks from | Rank 2 marks from | Opens at (1440×900) |
  | --- | --- | --- | --- |
  | Muni | 11.8 | 12.5 | 12.2: ranks 0 and 1 |
  | VTA | 10.6 | 11.4 | |
  | BART | 9.0 | 9.7 | 9.5: ranks 0 and 1 |
  | Ferries, Regional rail | always | always | everything |

- **The system's stations in the pane, `baymap/pane/SystemStations.tsx`.**
  - With one system on that isn't Caltrain, the Bay pane lists its stations above Caltrain's: one disclosure per line (colour, name, count), stops in the order the line runs.
  - A stop says the other lines that stop there and the systems to change to, in words, with the kit's ConnectionMark (an arc per system, heavier where lines meet).
  - Each stop is a button that brings it to the middle of the map at zoom 14 or closer (`controller.ts` › `showPlace`). It doesn't snap to a Caltrain station that happens to be beside it.
- **Tests:** `baymap/soloStops.test.ts`, `pane/systemStations.test.tsx`, new cases in `labels.test.ts`, and in `e2e/map-stops.spec.ts` (BART and Muni alone by rank, a T-only stop's dot found on the T as drawn, the list and a chosen stop, axe at both sizes in both themes).

## Stubbed or deferred

- **No kit change.** The other lines at a stop are small colour dots beside their names, in the pane's own CSS. A ConnectionMark with arcs in line colours would be a kit prop, with its README and preview; not done here.
- **The list needs the map.** It is built from `/map/network.json`, which the page fetches with MapLibre, so it isn't in the first paint or the no-script page. A rider's switches are client state, so the server never knows one system is on.

## Deviations from the spec

- `docs/map.md` said one system on is treated as Caltrain (ranks 0 and 1 from the start). It now shows by its own stop spacing. BART alone on a phone (zoom 8.74) therefore opens on rank 0 only, where it used to draw ranks 0 and 1. `docs/map.md` is edited to match.
- `docs/map.md` said every mark is a symbol and fades in over the Roll. A solo system's dots are lines and appear at once; its names still fade.
- `/map/network.json` was "without stop lists". It now carries each line's stops as indexes, never the feed's ids.

## Known bugs and rough edges

- **Rank 1 is generous for Muni.** "Busiest third" makes every N Judah surface stop rank 1, so at zoom 12 the N is a string of dots while the J has none. The rule is the network builder's (`tools/map/lib/network.mjs` › `ranks`), unchanged here.
- **Five Muni platforms have no listed stop beside them** (Taraval St & 17th Ave, Taraval St & 22nd Ave, Irving St & 8th Ave on a line; San Jose Ave & Geneva Ave and Wawona/46th Ave on none). They stay as their own marks. #225 is the real fix.
- **The pane lists one direction's stop names**, as the stop lists have them ("Van Ness Station Outbound").
- **With several systems on**, a line's 4 px step off Caltrain's in the near band still leaves its stops on the centreline (BART at Millbrae). Not new, and not changed.
- `packages/ui` › `stationpicker.test.tsx` failed once in `pnpm check` and passed on a rerun. Not touched here.

## Noticed outside scope

- The line names written along solo lines are single letters for Muni ("M", "K"), which read as stray marks at some angles.
