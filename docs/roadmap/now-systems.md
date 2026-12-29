# Now, for many systems: the landing page, and six kit refinements

Planned 2026-12-28 and 29; approved by the owner 2026-12-29. Nothing here is built yet: the four packages under "How it splits" each have a brief in this folder, with its plan at its foot. Delete this file when the last of them merges, moving anything still true into `docs/screens/`.

Lines marked **(owner)** are the owner's decisions, in their words or confirmed by them. Lines marked **(call)** were filled in by the author and are open to correction. Values marked *start* are starting points to tune by eye during the build.

Sketches: the canvas [Now: landing page for many systems](https://claude.ai/artifact/2gUSEcR9CGYRotKQ5WzhDz), exported to [`docs/design/now-systems/`](../design/now-systems/README.md). Board 1 is the desktop layout to build, boards 3 and 4 the phone, board 5 the kit refinements, board 6 the marks on the system chips (row 1 is the one chosen). Board 2 is the layout that was not chosen. The boards are drawn with today's kit, so they show the layout and not the refinements; the trains' positions on the line strip are made up, everything else is from the published timetable.

## Intent

Caltrip now draws six Bay Area systems on its map, but its first page still reads as a Caltrain page: nothing says which region it covers, and nothing lets a rider say "I ride BART". The owner wants the landing page to say it is the Bay Area's, with Los Angeles and San Diego to follow, and to let the rider choose a system. On desktop the page also spends its width badly: a Plan a trip card that repeats the Plan tab, three small cards in one column, and a line strip squeezed into one card's width. **(owner, 2026-12-28)**

## Goals

1. **Say the region.** The page says it is showing the Bay Area, and that Los Angeles and San Diego come next. **(owner)**
2. **Choose a system.** A rider can pick one of the six systems from the landing page: Caltrain, BART, VTA light rail, Muni Metro, Ferries, Regional rail. **(owner; the order is the repo's own, `SYSTEMS`, where the sketches put Muni before VTA)**
3. **One main card on desktop.** The saved trip and the next trains are one card. The Plan a trip card is removed: the Plan tab covers it. **(owner)**
4. **The line at a glance is desktop only and twice as wide:** it spans the full frame under the main card. **(owner)**
5. **Each system chip carries a mark:** the kit's vehicle glyph on a tile in the system's colour. **(owner, 2026-12-29, board 6 row 1)**
6. **Six kit refinements** (board 5) are adopted. **(owner: "the rest looks good including the proposed taste flags")**

## Non-goals

- Data for Los Angeles or San Diego, or any way to switch region. One region exists; it is named, not chosen. **(call)**
- Saved trips, fares, Plan, Timetable or Stations for any system but Caltrain. Those tabs stay Caltrain's. **(call)**
- Departure boards for the other five systems. See "What another system shows". **(call, the largest one here)**
- A line at a glance on phones. **(owner)**
- Agencies' logos. `CLAUDE.md` forbids them, and the owner chose the vehicle glyphs. **(owner)**

## Anti-goals

- A region control with options that do nothing.
- A time, count or position on the page that the published data or the live feed did not give.
- The page moving as islands hydrate (#114), or Now's first script going over its 45 KB limit.
- The six kit refinements leaking into the landing package's diff, or the landing work waiting on a full design-system pass.

## Approaches

Three desktop layouts were weighed.

- **A. A bar on top, one wide card (chosen).** Region line, then a row of six system chips, then one full-width card with the trip on the left and the next trains on the right, then the line strip at full width. Reads in the order the owner gave: region, system, trip. The line strip stays in the first screen at 1440 × 900.
- **B. Systems as a side panel.** The main card at about three fifths, a "Bay Area" panel beside it listing the six systems with their counts, the line strip below. It shows the coverage better, but the panel is taller than anything else on the page, pushes the strip below the fold, and gives a rarely used choice the most room.
- **C. Keep two columns, swap the Plan card for a systems card.** The smallest change, and it keeps every fault the owner named: three cards in a column and a strip one card wide.

The owner picked A on 2026-12-29.

## The page, Caltrain selected

Board 1 (desktop, from 960px) and board 3 (phone).

- **Region line.** A pin glyph, "Bay Area", and "Los Angeles and San Diego come next." in `ink-3`. It is text, not a control. On the phone the region is the second line of the system button ("Bay Area · 1 of 6 systems"). The page keeps one `h1`, the trip's, as today; the region is not a heading. **(call)**
- **System chips (desktop).** A `<nav aria-label="Transit system">` of six links in the repo's order (`SYSTEMS`: Caltrain, BART, VTA light rail, Muni Metro, Ferries, Regional rail). Each is a 44px pill: a 28px tile in the system's colour with its vehicle glyph (`KIND_ICON`, 17px), then the name. The selected one has `aria-current="page"`, a 2px `ink` edge, heavier type and a check glyph, so the state never rests on colour. Muni and VTA share a glyph, as do Caltrain and Regional rail; the name and colour tell them apart. **(owner for the glyphs; the rest a call)**
- **System button and sheet (phone).** One full-width button under the header: the selected system's tile, its name, "Bay Area · 1 of 6 systems", a chevron. It opens the kit's Sheet as the StationPicker opens it (full height, which is the Sheet's one modal form; the kit's Sheet has no scrim, so board 4's half-height sheet over a dimmed page is not what gets built), titled "Transit system" with "Bay Area" as its second line: six rows (tile, name, one line of facts, "Showing" with a check on the selected one), then "Coming next: Los Angeles and San Diego. Caltrip covers the Bay Area for now." The Sheet draws nothing while closed, so the six links are also in the page's HTML as the chips, shown on a phone only when script is off. **(call)**
- **The main card (desktop).** One surface in two panes with a hairline between them.
  - Left, the trip: eyebrow, the pair as the title with the reverse button, the service badge and train number, the two times on one row with a line between them, then "49 min · 13 stops" (the StopsDisclosure) on a row with "Leaves in 25 min" and the fare, then Start this trip and Remind me, then the StatusStrip. The grey inset block the hero has today is gone. Every state the hero has today (late night, last train, cancelled, the tip, the empty state's form) keeps its words and moves into this pane.
  - Right, the next trains: today's board, unchanged in content (four DepartureRows, never the hero's train, live where 511 has them), headed "After the 122" when the hero has a train and "Next trains · San Francisco southbound" when it doesn't, with "All departures at San Francisco" and the source line at the foot.
  - Below 960px the card is today's hero with "Also leaving", as board 3. **(owner for the merge; the arrangement a call)**
- **The line at a glance.** Unchanged in content, desktop only as today, now the full width of the frame under the main card, with "Open the live map" moved into its heading row. At this width the strip names only three stations (board 1); the LineStrip should name as many Express stops as fit without touching. **(owner for the width; naming more stations a call)**
- **Removed:** the Plan a trip card, `PlanCardIsland`, its inline script and its tests' Now cases. Anything only that card used goes with it.

## What another system shows

This is the part the owner has not seen drawn, and the data limits it. The repo holds published stop times only for ferries and regional rail (`network-timetables.json`, 485 trips); BART, Muni and VTA have lines, stations and live positions, and no timetable. So a departure board for all five is not possible without a new data package, and none of the five has fares, saved trips or a planner.

**(call)** In this work, choosing another system shows an overview, the same for all five:

- the system's name as the `h1`, with its tile;
- facts from `network.json` at build time: how many lines and stations, and its lines as a plain list, each name beside a swatch in the line's own colour (the kit's Chip is a button, and these do nothing when pressed);
- one live line from the live service's `network` view, in the words the map's system cards already use ("38 trains · estimated from BART's stop times", "No live data right now"; `baymap/cardWords.ts` and `words.ts`, without their "On ·" and "Off ·" switch prefixes, since this page has no switch);
- two links: "The live map" to `/map/` and "Every line, stop by stop" to `/map/lines/`. Neither changes which systems the map has switched on: that choice is the map's own, and it has no address;
- one honest line: "Caltrip has no departure times, fares or saved trips for BART yet. Plan, Timetable and Stations cover Caltrain."

It has no line strip and no second pane. Departure boards for the other systems are a follow-on that starts with a data package; this design does not cover it.

## How the choice is kept, and the addresses

**(call)** HTML first, no client router:

- `/` is Caltrain's page. Each other system has a static page, `/systems/<id>/` (`bart`, `muni`, `vta`, `ferry`, `rail`), under the Now tab. The chips and the sheet's rows are plain links, so they work without script.
- The last system chosen is kept on the device (`localStorage`, `caltrip.system`), written when a system's page is opened. `/` with another system stored and nothing after the path sends the rider to that system's page before first paint (`/?trip=none` and `/?at=…` stay where they are); `/?system=caltrain` (the Caltrain chip's address from another system's page) stores Caltrain and stays. No account, as with the saved trip.
- The Now tab and the brand link point at `/`, so they follow the stored system. A link that speaks of the rider's Caltrain trip (Ride's "← Now", the 404's "the next trains on your trip") points at `/?system=caltrain`: a rider coming off a Caltrain page is riding Caltrain.

## The six kit refinements

Board 5. They are a package of their own, first, because they change tokens and components every page uses. **(owner for adopting them; the values are *start*)**

1. **Heading weight.** `display`, `title` and `heading` go from 800 to 650, `display` and `title` to -0.02em.
2. **No card inside a card.** SavedTrip loses its `surface-2` inset; its parts sit on the card, divided by hairlines. (Board 5 says the inset's radius is larger than the card's. It isn't: the inset is `radius-card` inside a `radius-hero` card. The inset goes all the same.) This one is built by the layout package, which owns SavedTrip.
3. **Links.** No link is `link` blue any more; `link` stays for the focus ring. A link that stands alone as an action ("All departures at …", "Open the live map": the app's `.more` and the kit's like it) is `ink`, weight 600, with a 1px rule and an arrow. A link inside a sentence (the footer, the no-script text, alerts, InfoTips) is `ink` with a plain underline and no arrow, so the underline is its cue. **(call)**
4. **The active tab.** The README gives `signal` three jobs; the active tab is a fourth. On desktop the TabBar is words only, the active one `ink` with a 2px rule. The phone bar keeps its icons and drops the red the same way.
5. **Shadow and corner.** Cards take a 1px `border` edge and a 1px shadow (`shadow-card` becomes a 1px ring in `border` over the `shadow-float` blur, so no component needs an edge of its own); what floats over other content (a popover, a dialog) takes `shadow-sheet`; `radius-card` 18 to 14, `radius-control` 14 to 10, `radius-hero` 22 to 18.
6. **Labels.** The `label` style becomes sentence case, 13px on its 16px line (so no reserved height changes), weight 500, no tracking. Capitals stay on the service badges and on the PlatformPlan's drawing, whose words are a schematic's.

**Reach. (call, the second largest here)** The refinements are the whole app's, not only the kit's, or half of them would not show: the app's own `.card` (`apps/web/src/styles/app.css`, flat today, with no edge or shadow), its `.more` links, the link colour in `packages/ui/src/base.css`, and the capitals written by hand in six CSS files (most labels already use the `label` class) all change with the tokens. There is one card treatment everywhere, so the app's flat cards gain the 1px edge and `shadow-float`. The map's pane and sheet change with the rest, although they were drawn on their own canvas: a second look for one part of the app is the thing this pass removes. Hand-written label styles move to the `label` token as they are swept.

Each keeps 4.5:1 in both themes and its reduced-motion twin where it moves. The published Design System is not republished here (WP6 does that); the canvas above stays on the old copy until then.

## How it splits

Four packages that can all start at once, each one thread and one PR. **(owner, 2026-12-29: "such that it can be started by a few threads on boxes.dev"; the cut is a call)** Each owns its files outright, and the few lines two of them share are named in their briefs. `main` deploys to production, so each must leave the site right whichever of them merges first. This file, the briefs and `docs/design/now-systems/` must be on `main` before a thread starts.

| id | package | owns |
| --- | --- | --- |
| WP33 (#283) | [Kit refinements](wp33-kit-refinements.md): refinements 1 and 3 to 6, across the kit and the app | tokens, `base.css`, every kit component but SavedTrip and LineStrip, the app's CSS but Now's |
| WP34 (#284) | [Now's desktop layout](wp34-now-wide.md): the wide card, the board in it, the strip at full width, the Plan card removed, refinement 2 | SavedTrip, Now's page and its two islands |
| WP35 (#285) | [Systems on Now](wp35-now-systems.md): the region line, the picker, the phone's sheet, the five system pages, the stored choice | new files, and two lines of Now's page |
| WP36 (#286) | [The line strip names more stations](wp36-linestrip-names.md) | LineStrip |

## Left to the builder

- Breakpoints between 960px and 1200px, and what the two panes do when they don't both fit.
- Tests, `qa:browser`'s routes for the five new pages, the handoffs.
