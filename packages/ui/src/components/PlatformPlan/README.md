The Station tier of the live map: a schematic plan of one station, with tracks as rows (north to the right), side and island platforms as labelled slabs, the pedestrian tunnel, landmarks, trains in their passing states (arriving, at the platform, departing) and a banner under the plan for each.

The plan is schematic, not to scale or survey-accurate: it shows which platform serves which track and where things are relative to each other, nothing more. It is laid out in pixels, not scaled: rows have fixed heights, rails and ties land on whole pixels at any width, and no text is under 11px, so it stays crisp from 320 to 720px wide. Everything is vector (HTML boxes and one SVG strip of rails per track); there are no raster or pattern images.

**Layout.** Give it `tracks` (rows numbered from the top) and `platforms` as `{ after, label? }`: a platform after track 0 or after the last track is a side platform, anything between is an island. `closed` lists platform indexes drawn dashed and labelled "closed". `tunnelAt` (0–1 along the platforms) draws the tunnel band with a ramp dot on each platform. `landmarks` label the depot, plaza or VTA stop above or below the plan. `trackLabels` puts words in place of track numbers (`{ 1: "Northbound", 2: "Southbound" }`) for the many stations that publish no track numbers; the gutter at the left widens to fit them and the description says "one per direction". `closedTracks` draws a track's rails dashed with "closed" written on it. `ends` writes where each end of the line leads under the plan (`{ south: "San Jose", north: "San Francisco" }`). More than three tracks (Diridon) tightens the rows.

**Trains.** `trains` are `{ number, service, track, direction?, status, note? }`. A train is a pill in its service's colour (as TrainChip) with its number (`font-mono`, tabular) and its service's word, and a cab mark at its nose. Southbound (the default) comes in from the north (right); `direction: "nb"` is the mirror image.

- `arriving`: enters from its approach end with **Arrive** (solid: the number never fades) and brakes to a stop short of the platform's middle.
- `at-platform`: glides to the platform's middle; the edge it boards from is drawn on the platform's side.
- `departing`: pulls out toward the far end with **Depart**'s curve, its number still in view. Remove it when it is gone.
- `next`: a still, dashed outline at the approach end with its number and `note` ("in 13 min", "in 13 min, scheduled").

`boarding` and `departed` are the old names for `at-platform` and `departing` and are still accepted. Each move's length follows its distance (`brake`). Under reduced motion every state is drawn in place: nothing travels.

**Banners.** `banners` are `{ state, text, id? }`, one per train in a passing state ("Now arriving · Express 522 · southbound platform"). They render under the plan in one `role="status"` region (`aria-live="polite"`, `aria-atomic="false"`), the first part of the text bold. Each has a dot: the **Signal** pulse while arriving and at the platform (one of only two loops on the map; still under reduced motion), a still grey dot while departing. The words never blink. Give each banner its train as `id`: it then keeps its node while its state holds (a new node, and an announcement, only when the state changes); without an `id` a banner is keyed by its text, so keep that the same while the state holds. The status region is always there, empty when there are no banners.

**Accessibility.** The plan is `role="img"` with a name ("Palo Alto platform plan") and a description that spells the whole plan out in text: platforms, closures, the tunnel, every train with its direction, service, state in words and track, the next train's note, and landmarks. Colour never carries a state alone.

Its words are set in capitals, as a schematic's are: here and on the service badges only. A banner is a card at rest: `shadow-card` draws its edge.

Tokens: `ink`, `ink-2`, `ink-3`, `canvas` (the ground under a `next` outline; override with `--ct-plan-ground`), `surface`, `border`, `local-ring`, `past`, `signal`, `on-signal`, `limited`, `limited-ink`, `font-sans`, `font-mono`, `radius-card`, `shadow-card`, the motion durations and curves. Put the departures list in the sheet under it; do not use it for the whole line (that is the map's Line tier) or as a wayfinding map.
