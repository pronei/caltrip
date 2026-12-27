# Map: Lines

Part of [`../map.md`](../map.md). `/map/lines/`: the six systems as one diagram, an SVG drawn from `packages/data/diagram/layout.json` ([`../data/network.md`](../data/network.md) › Diagram) by `lines/Diagram.tsx`. Boards: `docs/design/lines-view/`.

Three sizes of one drawing (0.5, 1 and 2 of 1360 × 1440): **network** (ends, joins, rank-0 names), **lines** (the page's size: every line's name, the stations Lines adds, counts beside runs of street stops), **stops** (every stop named). No tiles, MapLibre, Compass, locate or attribution.

## Colour

- **Every line keeps its agency's own colour, whatever systems are on** (the system's token where none is published; Caltrain `ink`). The map's one-colour-per-system rule doesn't apply here.
- At the network size, lines sharing a corridor draw as one trunk stroke per system, unless one system is on alone.

## The page

- The server draws the diagram at the lines size; the model is never in a script. The view fetches `/map/diagram.json` once when it has to draw again: other systems on than the usual four, lines off, arriving from another map page, or live trains.
- A station whose other systems are all off is drawn as a plain stop of the one still on.
- Without script: the diagram, with the Caltrain stops as links to each Area, the shortcuts and the lists.

## Scrolling and size

- One focusable region that scrolls both ways by finger, wheel, arrow keys or drag, with no scrollbars drawn. It opens with San Francisco near the top, or with the address's pick in the visible part.
- **Drag** (`gesture.ts`): a mouse or pen moved over 5px pans, and its closing click is swallowed; less is a click. A press released off the region ends there. Fingers keep the browser's own scrolling.
- `overscroll-behavior: contain`; `touch-action: pan-x pan-y`, so a pinch steps the size and never zooms the page.
- **Zoom in / Zoom out**, `+` and `−`, pinch, and ctrl with the wheel each step one size about the same point, said politely ("Lines, size 2 of 3."). At an end the button keeps its tab stop with `aria-disabled` and says why.
- A step is a Glide (FLIP); leaving names Depart before it, arriving names Arrive after it, figures swap at once.
- Once script runs the Caltrain links leave the tab order: the region is one tab stop and the strip is the keyboard's way in.

## Picks

- A train's mark picks it (`?train=`); a second tap lets it go. A station's mark, 44px target or name picks the station (`?stop=`, `caltrain:<id>` or the network id; `lines/stop.ts`). A stroke, a line's name or its end chooses that line in the strip.
- **One pick at a time:** each clears the other's address. Empty drawing or Escape lets go; Escape returns focus to the row that made the pick. A phone's risen sheet comes down on the next Escape. Leaving Lines lets its station go.
- Targets are 44px, cut halfway to a nearer mark so none holds another station (`marks.ts` › `hitAround`). A press on a station's painted mark under a train's target is the station's.
- **The station card** (`StationCard.tsx`): its name, its systems, its lines as action chips, what it changes for, which lines end there, links to a Caltrain stop's Area and platforms, a close mark. It holds no times.

## The pane

Under the pick's card, two tabs ("Lines panel"): **Line** and **On the map** (the Bay pane's cards, Key and Roads). Line shows first, and again whenever a line is chosen, a train is picked or a pick is let go. The choice is never stored. The phone's Systems button shows On the map first.

**The strip** (`LineStrip.tsx`, `strip.ts`) is one line, stop by stop:

- A real `<select>` labelled "Line", grouped by system; switched-off systems and lines are disabled and say so. The strip shows only a line that is drawn: the chosen one, else Caltrain, else the first drawn.
- An `<ol>` of stops. A Caltrain stop links to its Area. Another system's is a button that picks it, followed by chips for its other lines there, which switch the strip and keep focus on that stop.
- Three or more quiet street stops fold into one disclosure. A fold never holds a train, a line's end or a picked stop.
- Each train is a button between the two stops it is between, said in full (`rowWords`). A train with neither stop on the line has no row: none is invented.
- The heading counts trains only in a live view. With no live data it places none and says why; an empty live line says "No trains on this line right now".
- A row's focus rings its mark on the diagram and brings it into view. A train picked on the diagram brings its row into view without moving focus. A station picked brings its card to the list's top.

**The phone:** choosing a line on the drawing raises the sheet from peek to half at the strip; a pick raises it to its card, and the list stays there.

## Names (`lines/names.ts`)

- Each name is on the side the layout gives it. With every system on, no name overlaps another or crosses a stroke or tie, at any size (tested).
- At the lines size a ferry terminal is named only where it connects.
- A terminal's drawn name drops a last "Ferry Terminal", "Terminal" or "Dock" where what is left is still unique. Its accessible name stays full.
- Other names are the feed's, as listed ("Sfo", "Oak").
