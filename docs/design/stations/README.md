# Stations overhaul

Pictures of the Claude Design canvas **Stations overhaul** (https://claude.ai/artifact/UujfN5Q4cWq6NcJ8iZSzAq), exported 2026-12-30 with `pnpm design:shots`. Each board is rendered from the canvas's own files at its own size, so it is what the canvas shows; an interactive board shows its first state. `source/` holds each board's markup (`*.dc.html`), the canvas index (`canvas.json`) and the canvas's stylesheets: read them for exact copy, data and the states a picture doesn't show.

Design system on the canvas: Caltrip (https://claude.ai/artifact/WS6jHvPxkWhoULNWvfQMxd, version 1796759113-73da, copied 2026-12-29T09:23:29Z).

## Boards

| # | Board | Size | Picture |
| --- | --- | --- | --- |
| 1 | By line · every station hangs on its line (interactive) | 1440 × 900 | [01-Main.png](01-Main.png) |
| 2 | Line card · hover a system with several lines (interactive) | 1440 × 900 | [02-LineCard.png](02-LineCard.png) |
| 3 | BART chosen · Grey and Orange switched off (interactive) | 1440 × 900 | [03-LinesOff.png](03-LinesOff.png) |
| 4 | Search · “san” (interactive) | 1440 × 900 | [04-Narrow.png](04-Narrow.png) |
| 5 | Pane · Millbrae (interactive) | 1440 × 900 | [05-OpenPhoto.png](05-OpenPhoto.png) |
| 6 | Pane · a BART station (interactive) | 1440 × 900 | [06-OpenBart.png](06-OpenBart.png) |
| 7 | Pane · San Jose Diridon, Railroad Earth (interactive) | 1440 × 900 | [07-OpenDark.png](07-OpenDark.png) |
| 8 | Pane · every section (interactive) | 480 × 1940 | [08-PanePhoto.png](08-PanePhoto.png) |
| 9 | Phone 390 · by line (interactive) | 390 × 844 | [09-Phone.png](09-Phone.png) |
| 10 | Phone 390 · tap a system, its lines open (interactive) | 390 × 844 | [10-PhoneCard.png](10-PhoneCard.png) |
| 11 | Phone 390 · Millbrae, as a sheet (interactive) | 390 × 844 | [11-PhoneOpen.png](11-PhoneOpen.png) |
| 12 | Motion · verbs and what is new | 1600 × 800 | [12-Motion.png](12-Motion.png) |
| 13 | Set aside · A · by system (interactive) | 1440 × 900 | [13-BySystem.png](13-BySystem.png) |
| 14 | Set aside · C · A to Z (interactive) | 1440 × 900 | [14-AZ.png](14-AZ.png) |
| 15 | Set aside · departures-first pane (interactive) | 1440 × 900 | [15-OpenBoard.png](15-OpenBoard.png) |
| 16 | Set aside · departures-first, every section (interactive) | 480 × 1670 | [16-PaneBoard.png](16-PaneBoard.png) |

## Notes on the canvas

- **By line, with a card of switches for each system’s lines**
- Every board but Motion is live. Hover BART, Muni Metro, VTA, Ferries or Regional rail for its lines and switch some off; move the pointer away and the card goes. Type in the bar, click any of the 298 stations, press Escape.
- **The station pane, photo first**
- Data: station names, lines and their ends are 511’s regional GTFS. Caltrain departures are the published weekday timetable at 5:42 PM. The alert and the facts under “At the station” are illustrative. No BART, Muni, VTA or ferry times are shown: none can be sourced yet.
- Photos: five stations carry a real one from Wikimedia Commons, credited on the picture (Millbrae, Palo Alto, San Jose Diridon, San Francisco, Embarcadero on BART). The rule: the station’s lead picture on Wikipedia, or failing that the newest sharp one in its Commons category. The rest still show the placeholder. The map is a drawing standing in for a crop of Caltrip’s own tiles.
- **Phones, and the motion**
- Phones have no hover. A tap on a system chooses it and opens its lines, all on. A tap anywhere else, or a scroll of the list, closes the card. A second tap on the chip brings it back.
- **Set aside**
