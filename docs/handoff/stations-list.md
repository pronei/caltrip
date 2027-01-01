# Handoff — `stations-list` thread (WP37, #293)

## Shipped
- **The list** (`apps/web/src/lib/stationsList.ts`, `apps/web/src/stations/model.ts`, `List.tsx`): all 298 stations by line, as links in the HTML.
- **Chips and search** (`SystemChips.tsx`, `islands/StationSearchIsland.tsx`): one system at a time, the count in the bar, matches marked. Places and "Near me" moved to `Places.tsx` unchanged.
- **The card of lines** (`LineCard.tsx`, `useLineCard.ts`).
- **Kit:** SystemTile in its own folder with sizes 24 and 20; Chip's `leading`, `detail`, `trailing`; Search's `status` and `after`; `useShunt` and `shuntPlan`.
- **Tests:** `e2e/stations-list.spec.ts` (35), and units for the list, the model, the chips, the card's hook and the kit's additions.

| | Before | After |
| --- | --- | --- |
| First script, gzip (limit 45 KB) | 19.5 KB | 27.8 KB |
| HTML | 31.5 KB (8.5 KB gzip) | 568.6 KB (34.2 KB gzip) |

The HTML is 31 stations against 298 on several lines each; about a third of it is the marks' drawings.

## Beside the boards
Left, the board; then the build, light and dark.

| Board | Board | Light | Dark |
| --- | --- | --- | --- |
| 1 By line | ![](../design/stations/01-Main.png) | ![](stations-list/list-1440-light.png) | ![](stations-list/list-1440-dark.png) |
| 2 Line card | ![](../design/stations/02-LineCard.png) | ![](stations-list/card-1440-light.png) | ![](stations-list/card-1440-dark.png) |
| 3 Lines off | ![](../design/stations/03-LinesOff.png) | ![](stations-list/lines-off-1440-light.png) | ![](stations-list/lines-off-1440-dark.png) |
| 4 Search | ![](../design/stations/04-Narrow.png) | ![](stations-list/search-1440-light.png) | ![](stations-list/search-1440-dark.png) |
| 9 Phone | ![](../design/stations/09-Phone.png) | ![](stations-list/list-390-light.png) | ![](stations-list/list-390-dark.png) |
| 10 Phone, card | ![](../design/stations/10-PhoneCard.png) | ![](stations-list/lines-off-390-light.png) | ![](stations-list/lines-off-390-dark.png) |

The card is opened by a press in these pictures, so its system is chosen; resting a mouse opens it without choosing, as board 2 shows.

## Deviations from the brief and the boards
- **Stanford** isn't in the network file (no regular service); it is added from the schedule, in its place on the line.
- **VTA says "stations"**, as Now and the boards do; the brief said "stop".
- **The ferries say "routes"** in the card and on the chip, as Now does.
- **The Triangle ferry** ends where it began: "From San Francisco Ferry Terminal and back".
- **Station names** drop the feed's "BART", "Caltrain", "Station" and "No Service to …" in rows too, as the boards do.
- **Enter with "millbr"**: two stations match now, so Enter opens the first when all share one name and a rider can change between them. Two cities' Civic Centers open nothing.
- **SystemTile already existed** inside SystemPicker (WP35). It moved; SystemPicker, outside this package's paths, changed only its import.
- **With lines off a chip's spoken name drops "stations"** ("BART, 50, 5 of 6 lines"): a name must hold the visible words in order (WCAG 2.5.3).
- **The card also closes when keyboard focus leaves it**, and its list is shorter on a short screen so its foot clears the tab bar.
- **The list Carries in its own batch**, not with `carry()`, which froze the page about 400 ms with this many rows; now about 85 ms.
- **Not as the boards:** Caltrain's head has its line's dot, not the large tile (the brief); "4 of 6 lines" is plain words, not a sand badge (the brief); rows also show this system's other lines as dots (the brief); long names wrap; a phone's finder and the desktop's scroll away with the page (the prototype's stick).

## Calls built as written
Places know only the systems they did; the line switches aren't stored or shared with the map's; "Near me" is "Use my location" renamed.

## Known bugs and rough edges
- On a phone slowed four times, going back to "All" draws one frame of about 290 ms.
- Not checked on a real phone: needs the owner.
- From 600 to about 1100px the chips wrap, and a card under the first row covers chips of the next ones until the mouse leaves it.
- The 12 stops on no line link to the Lines view, which says they aren't on it this week; WP38's pane (#294) is where they belong.

## Noticed outside scope
- SystemCard draws its own tile, and `BRAND.md`'s motion table has no Shunt: #296.
