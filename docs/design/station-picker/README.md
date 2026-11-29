# StationPicker

Pictures of the Claude Design canvas **StationPicker** (https://claude.ai/artifact/QJu2j8LeK11HL5UP7nDyqX), exported 2026-11-29 with `pnpm design:shots`. Each board is rendered from the canvas's own files at its own size, so it is what the canvas shows; an interactive board shows its first state. `source/` holds each board's markup (`*.dc.html`), the canvas index (`canvas.json`) and the canvas's stylesheets: read them for exact copy, data and the states a picture doesn't show.

Design system on the canvas: Caltrip (https://claude.ai/artifact/WS6jHvPxkWhoULNWvfQMxd, version 1795828445-f76c, copied 2026-11-28T11:06:56Z).

## Boards

| # | Board | Size | Picture |
| --- | --- | --- | --- |
| 1 | StationPicker · component card | 1760 × 2200 | [01-Main.png](01-Main.png) |
| 2 | Open on a phone: nothing typed, filtered, no match | 1330 × 2240 | [02-SheetStates.png](02-SheetStates.png) |
| 3 | Part · the bar (try it) (interactive) | 390 × 160 | [03-Bar.png](03-Bar.png) |
| 4 | Part · the open list (try it) (interactive) | 390 × 760 | [04-List.png](04-List.png) |
| 5 | Plan · 390 · closed · Daylight (interactive) | 390 × 844 | [05-PlanPhone.png](05-PlanPhone.png) |
| 6 | Plan · 390 · To open · Daylight (interactive) | 390 × 844 | [06-PlanPhoneOpen.png](06-PlanPhoneOpen.png) |
| 7 | Plan · 390 · closed · Railroad Earth (interactive) | 390 × 844 | [07-PlanPhoneDark.png](07-PlanPhoneDark.png) |
| 8 | Plan · 390 · To open · Railroad Earth (interactive) | 390 × 844 | [08-PlanPhoneOpenDark.png](08-PlanPhoneOpenDark.png) |
| 9 | Plan · 1440 · closed · Daylight (interactive) | 1440 × 900 | [09-PlanDesk.png](09-PlanDesk.png) |
| 10 | Plan · 1440 · From open · Daylight (interactive) | 1440 × 900 | [10-PlanDeskOpen.png](10-PlanDeskOpen.png) |
| 11 | Plan · 1440 · closed · Railroad Earth (interactive) | 1440 × 900 | [11-PlanDeskDark.png](11-PlanDeskDark.png) |
| 12 | Plan · 1440 · From open · Railroad Earth (interactive) | 1440 × 900 | [12-PlanDeskOpenDark.png](12-PlanDeskOpenDark.png) |
| 13 | The three places it lives (interactive) | 1360 × 1600 | [13-Places.png](13-Places.png) |
| 14 | Spec and decisions | 1280 × 2300 | [14-Spec.png](14-Spec.png) |
| 15 | Swap · the move (try it) (interactive) | 1040 × 760 | [15-Swap.png](15-Swap.png) |
| 16 | Swap · frame by frame | 2480 × 2820 | [16-SwapFrames.png](16-SwapFrames.png) |
| 17 | Reversing direction · spec and decisions | 1280 × 2500 | [17-SwapSpec.png](17-SwapSpec.png) |
| 18 | Timetable · 390 · Daylight (interactive) | 390 × 844 | [18-TimetablePhone.png](18-TimetablePhone.png) |
| 19 | Timetable · 390 · Railroad Earth (interactive) | 390 × 844 | [19-TimetablePhoneDark.png](19-TimetablePhoneDark.png) |
| 20 | Timetable · 1440 · Daylight (interactive) | 1440 × 900 | [20-TimetableDesk.png](20-TimetableDesk.png) |
| 21 | Timetable · 1440 · Railroad Earth (interactive) | 1440 × 900 | [21-TimetableDeskDark.png](21-TimetableDeskDark.png) |

## Notes on the canvas

- **StationPicker**
- **Plan · 390 × 844**
- Data on this canvas: stations, order, zones, Express stops and short names are the 511 GTFS feed (20261113). Plan's times and fare are the published weekday timetable for Thu Oct 22, 2026, 5:57 PM. Illustrative: the Near you location (a point by Mountain View station) and the saved trip (the app's fixture, San Francisco ↔ Palo Alto).
- **Plan · 1440 × 900**
- **In context · Spec**
- **Reversing direction · second pass**
- **Timetable · 390 × 844**
- Press Swap on any bar on this canvas: the Plan boards above, The three places it lives and these Timetables all run the move. Tweaks on the Swap, Timetable and Plan boards: Slow (×4, ×10), Reduced motion, and Ready, where 600ms shows what happens when the new rows aren't there yet (illustrative). Data: the Timetable rows, both ways, are the published timetable (511 GTFS 20261113) at 5:57 PM on Thursday, October 22, 2026, from 40 minutes back to three hours ahead, as the island shows them. The weekend tab is Saturday, October 24. Plan now carries Palo Alto to San Francisco too: four trains after 5:57 PM and the same $8.50 fare.
- **Timetable · 1440 × 900**
