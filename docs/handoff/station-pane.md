# Handoff — `station-pane` thread (WP38, #294)

## Shipped
- **Kit:** the Sheet's `scrim` and `size="wide"`.
- **A file for each station** (`apps/web/src/lib/stationPane.ts`, `pages/stations/pane/[system]/[slug].json.ts`): 298 of them, each under 2 KB. The station's page reads its empty-board words and connection cards from the same place; its HTML came out byte for byte the same.
- **The pane** (`apps/web/src/stations/StationPane.tsx` and the sections beside it), opened by a row and held by the address.
- **Photos** (`tools/photos`): all 31 Caltrain stations and BART's Embarcadero.
- **Tests:** `e2e/stations-pane.spec.ts` (44), and units for the file, the address, the Sheet's scrim and the photo list. `qa:browser` now visits `/stations/?station=millbrae`.

| `/stations/`, gzip | Before | After |
| --- | --- | --- |
| First script (limit 45 KB; +1 KB allowed) | 28,788 B | 29,529 B (+741) |

## Beside the boards
Left, the board; then the build, light and dark. In "every section" the elevator alert and the 6 minutes' delay are a made-up 511 answer, as on the board; the other pictures have no live service, so the timetable alone. The list behind the pane is as it was before #298 grouped it by system.

| Board | Board | Light | Dark |
| --- | --- | --- | --- |
| 5 Millbrae | ![](../design/stations/05-OpenPhoto.png) | ![](station-pane/millbrae-1440-light.webp) | ![](station-pane/millbrae-1440-dark.webp) |
| 6 BART | ![](../design/stations/06-OpenBart.png) | ![](station-pane/bart-1440-light.webp) | ![](station-pane/bart-1440-dark.webp) |
| 7 Diridon, dark | ![](../design/stations/07-OpenDark.png) | ![](station-pane/diridon-1440-light.webp) | ![](station-pane/diridon-1440-dark.webp) |
| 8 Every section | ![](../design/stations/08-PanePhoto.png) | ![](station-pane/sections-480-light.webp) | ![](station-pane/sections-480-dark.webp) |
| 11 Phone | ![](../design/stations/11-PhoneOpen.png) | ![](station-pane/millbrae-390-light.webp) | ![](station-pane/millbrae-390-dark.webp) |

## Deviations from the brief and the boards
- **The scrim has no name.** The brief gave it "Close station details". It is hidden from screen readers instead: Close says it, and the page behind is inert.
- **The scrim is light ink at 40% in both themes.** Dark theme's `ink` is near white and would light the page up; board 7 darkens it.
- **Cancelled trains aren't among the next three but named under them.** The kit's row has no cancelled state (#299).
- **A file that hasn't come in six seconds** counts as one that can't: the sentence and the link, replaced if it comes after all.
- **A double click** opens the pane and leaves it open; the scrim ignores the second click.
- **Stanford** has no Plan links: no train calls there, so both would fail.
- **A station a rider can change to isn't said twice:** a route card for a system that has a button is left out.
- **A stop on no line's list** (12 of Muni's, "Other stops" since #298) says why in #298's words, and has no link to the Lines map, which doesn't draw it.
- **Systems inside a sentence** are as elsewhere in the app: "Change for regional rail", "for ferries".
- **The name waits up to 300 ms for the file,** so the photo above it doesn't push it down.
- **If the pane's code can't be had,** the row's link is followed.
- **`stations-list.spec.ts`**, WP37's, has one line changed: a tap on a row opens the pane now.
- **Not as the boards:** the licence is a link and the credit says "cropped" (the brief); no "live from 511" pills, no "At the station", no map picture, no placeholder photo (the brief); the bus routes are their own card, linked to each agency.

## Calls built as written
No times for other systems. No page for their stations. A train in its operator's colours may be in a photo; no photo whose subject is a recognisable person. The sections don't stagger in. The row's name Carries to the title.

## Photos
Every Caltrain station has one. Three don't use their article's lead: Mountain View (a ramp), Santa Clara (riders close to the camera), Tamien (VTA's platform). Worth a look from the owner:
- **Old ones:** California Avenue (2007), Hayward Park (2009), Menlo Park (2010), and College Park, Capitol, Morgan Hill and San Martin (2012).
- **Diesel trains** that no longer run there: Broadway, San Antonio, Redwood City (2018), South San Francisco (2021), Mountain View (2024).
- **Gilroy's** building carries a Greyhound sign.

The tool ran by hand as `caltrip-photos/1`, without a contact, since #294 had no answer.

## Offline
The service worker is unchanged and answers for neither `/stations/pane/**` nor the photos. In one visit, a station already opened opens again in full. After a new load offline, the pane has the name and "Station details need a connection the first time.", even for a station seen before (#300).

## Known bugs and rough edges
- Not checked on a real phone: needs the owner (the sheet, the phone's Back, a photo on a slow connection).
- On a slow line the station's file can land after the 300 ms; the photo's place then pushes the name down by its height.

## Noticed outside scope
- The station's full board shows a cancelled train as a normal row: #299.
- The worker keeps nothing of the pane: #300.
