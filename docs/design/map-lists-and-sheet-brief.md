# Design handoff: the map's lists, the station card on a phone, the phone's sheet, and one chip for the kit

For Claude Design, in the Caltrip Design System (https://claude.ai/artifact/WS6jHvPxkWhoULNWvfQMxd). The system is read-only and code-synced: design against its tokens and components, and hand back boards, specs and states, not edits to the published system. Where you need a component the system doesn't have, draw it as a component board with every state and a spec, and say it is new.

Work on the **Map pane** canvas (https://claude.ai/artifact/Ahi3UngVgHKz2qP4Yq5krJ, exported to `docs/design/map-pane/`) as its fourth pass. Add boards after the existing ones and change none of them.

Read first: [`docs/superpowers/specs/2026-12-07-map-lists-and-phone-sheet-notes.md`](../superpowers/specs/2026-12-07-map-lists-and-phone-sheet-notes.md). Lines marked (owner) are decided. Lines marked (call) are proposals you may confirm or change; say which you changed and why.

## To attach with this brief

- The notes above, and the briefs built from them: `docs/roadmap/wp25-station-cards.md`, `wp26-system-lists.md`, `wp27-phone-sheet.md`
- `docs/handoff/map-pane.md` (the open differences D1, D4, D9 to D12) and `docs/handoff/muni-refine.md`
- `docs/kit.md`, and `docs/map.md` › The sheet
- `docs/design/station-card/05-Spec.png`, `06-PhoneA.png`, `07-PhoneADark.png`
- The text of issues #235 and #243

## Rules that hold

- No agency logos or wordmarks.
- Colour never carries meaning alone: a word or glyph travels with it.
- Text is 4.5:1 on its ground in both themes (Daylight and Railroad Earth). Touch targets are 44px.
- Motion uses only the system's verbs (Arrive, Depart, Glide, Roll, Signal, Carry, Doors). Figures never fade. Nothing bounces. Every motion has a reduced-motion twin.
- Times and train numbers are mono with tabular figures.
- Label every illustrative value on the boards.

Draw each ask at desktop 1440×900 and phone 390×844, in both themes, with every state.

## The asks

### 1. Line chips, and one chip for the kit (#236, #235)

A row of chips, one per line of a system, one pressed at a time. Each is in the line's own colour. The owner wants colour and icons in place of names; the rule above means a chip still needs a glyph or code.

- Decide what a chip carries for each system:
  - BART, whose lines are named by colour: Blue, Green, Grey, Orange, Red, Yellow.
  - VTA: Blue, Green, Orange, Holly Trolley.
  - Muni: J, K, L, M, N, T.
  - Regional rail: ACE, Capitol Corridor.
  - Ferries: twelve routes sharing five colours.
- The notes propose two-letter codes (Bl, Gn, Gy, Or, Rd, Yl). Confirm or replace them.
- The Alerts page needs the same control: chips to filter alerts by subject (trains, a station, an elevator, planned work), shown only when there are more than five alerts. Design one pressed-or-not chip that serves both, with and without a colour, and show it on an Alerts board at both sizes.
- States: rest, hover, focus, pressed, disabled, a row that wraps, a system with one line (no chips).

### 2. A system's card with its lists (#236)

With exactly one system on that isn't Caltrain, its card in "On the map" is open and holds: the line chips, the chosen line's heading ("Green line · 9 trains"), its trains, its stations.

- A train's row is a button: the kind's icon, where the train is, how its place is known ("estimated", "reported 20 seconds ago"), grouped by destination. Show picked, and the states with no trains, loading, and a silent feed.
- A station's row shows the other lines that stop there as chips; pressing one switches the group to that line with the same stop in view. Show a stop on one line, on five, and one with a change to another system.
- Draw BART alone, Muni alone and Ferries alone.
- Then answer the owner's "eventually": what Caltrain's card looks like if its trains and stations move into it too, and what the top of the pane holds then.

### 3. The station card on a phone (#232)

Boards 6 and 7 of the Station card canvas drew it floating under the mark. The owner changed that: under 900px the card is in the bottom sheet, at the top of its body, with a Back that returns the map to the view before the pick, and a Close that leaves the map where it is.

- Draw the sheet at half with the card: head, Back, Close, three departures, source line.
- Draw the two-line glance at peek.
- Draw each empty state: no live times, nothing expected in the next hour, out of date, loading.
- Draw a picked station after a picked train; they never show together.
- Say whether a half sheet should shrink to fit when the card is shorter than half the screen.

### 4. The phone's sheet (#247)

Today its handle is a button that steps peek, half, full, peek. The proposals: the handle and header can be dragged and settle on the nearest height; the step goes up then down; the Systems button is a toggle that closes what it opened; a tap on empty map lowers the sheet.

- Draw the handle's affordance, the sheet mid-drag, and the Systems button open and closed.
- Give the motion for a drag let go at each height, and the move to full, in the system's verbs with durations.

### 5. Small rulings, on one spec board

For each, say "as the canvas" or "as built", in a sentence.

- **Toggle's on colour:** built in signal red, so switches sit beside red Express chips. The canvas's spec proposed ink with a tick.
- **TrainChip width** in the picked card and "Caltrain from here": the canvas's 46px minimum, or the kit's default that fits its figures (D10).
- **Estimated trains on the map:** the wide pale halo as built, or the canvas's small dot with a faint glow (D1).
- **The source line under "Caltrain trains now":** the built sentence that counts positions by source, or the canvas's shorter one (D4).
- **"Caltrain from here":** name the service day or not (D9).
- **On a phone at half:** where the camera holds an Area's station (D11); how many Peninsula names show at the opening zoom (D12).
- **The Roads row:** is the switch disabled while traffic is unavailable, and how is a stale copy worded (#243).
- **The peek glance's next-stop time:** does it say where the time came from (#240).

## Hand back

- The boards.
- One "Spec and decisions" board for this pass: measurements in tokens, keyboard order, what a screen reader hears, and motion.
- A short list of what is new for the kit: each new component or prop, with its states.

## After the answer

The canvas is exported again into `docs/design/map-pane/` (`docs/design/README.md` › Exporting a canvas). The briefs for WP25, WP26 and WP27 are edited where the design changed a proposal, and their threads build to the boards; #235 builds the chip on its Alerts board.
