# The owner's rulings of 2026-12-06 and 12-07: lists by line, the station card on a phone, the phone's sheet, Now

Date: 2026-12-07. Status: the owner's rulings on five open issues (#236, #232, #167, #169, #72), each set against what `main` does today (`ed9a980`), with what follows from it. Cut into three new packages (WP26 to WP28) and one changed brief (WP25); the briefs are in [`docs/roadmap/`](../../roadmap/). Nothing here is built yet.

Lines marked **(owner)** are the owner's words. Lines marked **(call)** are the author's and open to correction; a thread builds a call as written and says so in its handoff. Values marked *start* are starting points.

No canvas was drawn for any of this. Each package builds plainly from the kit's tokens and components, to the boards that already exist where they apply, and its handoff shows the result in both themes at both sizes so the owner can ask for a design pass.

## 1. Any system's trains can be picked from a list (#236 → WP26)

**(owner, 2026-12-06)** "Let's unify how Caltrain trains have buttons with those for BART, VTA, Muni, etc: let it be such that buttons work only if it's the only transit system enabled."

**Today.**
- Only Caltrain's trains are in the page as buttons: "Caltrain trains now" at the top of the Bay pane (`apps/web/src/baymap/pane/TrainsNow.tsx`), whatever else is switched on. Every other system's trains are drawn dots: a pointer can pick one, nothing can focus one, so a keyboard or screen-reader rider can't.
- A picked train of another system already has its card and its words: "BART · Green line to Daly City", where it is, how its place is known (`words.ts` › `otherTrainParts`).
- Since #244, with one system on that isn't Caltrain, the Bay pane lists **that system's stations by line** (`pane/SystemStations.tsx`): a section of its own above Caltrain's stations, one `<details>` per line with the line's colour, name and count, each stop a button that brings it to the middle of the map. A stop says the other lines that stop there in words, "Also K, L, M and N", and the systems to change to.
- `/map/network.json` carries what this needs: each line's stops in order (`PageLine.stops`), and for each station the lines that stop there (`PageStation.on`) and the systems to change to (`PageStation.change`). The network view's vehicle carries its `line`, `destination`, `prev`, `next` and `source`.

**The issue's four questions, as the owner answered them.**

1. *What a train without a number says, and whether the map shows a chip for it.* **(owner)** "maybe just the icon for now … for BART we can use the line name", then "Fine" to: the kind's icon, a swatch in the line's colour, the line and destination, where it is and how that is known. No chip on the map for another system's train: it stays a dot, and its badge when picked.
2. *Where the list lives.* **(owner)** "Let's keep it in the system's card - so Caltrain too would eventually move onto its own system card instead of showing all stops globally even when multiple transit systems are enabled."
3. *How long it may be.* **(owner)** "grouped by line - use color/icons instead of the name for better visual representation (can we also have links to other lines in case of connections? so a tap just switches the group?)"
4. *Caltrain.* **(owner, 2026-12-07)** "let's keep caltrain on by default and the singular system then": Caltrain's list stays where it is, on whenever Caltrain is, whatever else is on; every other system gets its list when it is the only system on. (The first answer, no Caltrain list while other systems are on, was withdrawn once it was clear the default map would then have no way to a train without a pointer.)

**So (call, from those answers).**

- **Where.** With exactly one system on that isn't Caltrain, that system's card in "On the map" is shown open, and under its key it holds the system's lists. The stations list of #244 moves there from its own section; the trains list is new and sits above it.
- **One line at a time, chosen by its colour.** At the top of the lists, a row of **line chips**, one per line in the key's order. Each is a real button (`aria-pressed`), 44px to touch, in the line's own colour (the system's token where the agency publishes none), with a short code inside. One line's group shows at a time; choosing a chip shows that line's trains and stations and nothing else moves. The first line in the key's order is chosen at first, or the line of the picked train or station when there is one.
- **The code on a chip.** Colour never carries meaning alone (`CLAUDE.md` › Component rules), and BART's line names are colours, so a chip can't be a bare swatch. It carries the shortest code that tells its system's lines apart, at most three letters, from one tested function over the network file's names: a name of three letters or fewer as it is (Muni's J, K, L, M, N, T); a name's initials where it has several words ("Altamont Commuter Express" → ACE, "Capitol Corridor" → CC, "Holly Trolley" → HT); otherwise two letters of the name with "Line" dropped (Blue → Bl, Green → Gn, Grey → Gy, Orange → Or, Red → Rd, Yellow → Yl). The line's full name is the chip's accessible name and the heading of its group ("Green line · 9 trains"), so the name is never more than a glance away. The ferries' twelve routes share five colours and have no short names: their chips keep the route's name, without a trailing "- San Francisco Ferry" or "Ferry", and wrap.
- **A line's trains.** Under the heading, grouped by where they are going ("To Daly City", "To Berryessa/North San José"), each group in the order the line runs. A row is a real button with `aria-pressed`, one pick at a time: the kind's icon, where the train is by the network file's station names ("Between Union City and South Hayward", "At Embarcadero"), and how its place is known with the kit TrainMark for that state ("estimated", "reported 20 seconds ago"). Every word is `otherTrainParts`'s; a part the view doesn't give is left out; nothing is invented. Choosing a row picks the train as a tap on its dot does. A line with no trains in the view says "No trains on this line right now" only once the network stream has answered.
- **A line's stations.** Below its trains, the list #244 built, for the chosen line. Where a stop is on other lines of the system, those lines show as their chips after its name, in place of "Also K, L, M and N", and **each is a button that switches the group to that line and keeps the same stop in view**: the list scrolls to that stop in the new group and focus moves to its button. The systems to change to stay as words ("Change for BART, Ferries"): switching systems is the switches' job, and a link there would change what the map draws.
- **Caltrain is unchanged in this package.** Its trains list and its stations stay where they are. Moving them into Caltrain's own card is the owner's "eventually" and is not cut here.
- **The map.** Nothing new is drawn. Another system's train stays a dot, with no chip; picked, it is its badge (#237).
- **What holds whatever is built.** Real buttons; one pick at a time; the lists are in the page's order after the map; "estimated" is said where a place is estimated; `/map/` stays inside its 70 KB first script, so the lists' code loads with the map's lazy chunk (they need `/map/network.json`, which comes with the map anyway).

**Open.** Whether the chips' codes read well for BART and VTA, whose riders know the lines by colour names; a design pass may prefer the word. The function is one place to change.

## 2. A card for any station: the phone (#232, WP25)

The owner confirmed the spec board's six proposals on 2026-12-06 ("Confirm all six"). On 2026-12-07 two of them changed for the phone. One pick at a time, `?stop=<system>:<id>`, the Stations list as the keyboard's way in, and the service's `stop/<id>` view stand as confirmed. The desktop's card, beside the mark with the pane left alone, stands as the owner chose on 2026-12-01.

**(owner, 2026-12-07)** "This card should be in the bottom pane sheet (with back mapped to zooming out to the previous view state)."

**Today.** The boards (`docs/design/station-card/`, 6 and 7) draw the phone's card floating under the mark, over the map, with the sheet lowered to its peek. A picked train on a phone already lives in the sheet: its card heads the sheet's body and its two lines are the glance at peek.

**So (call).**

- **Under 900px the station's card is in the sheet**, at the top of its body, where a picked train's card goes. It is the same card (head, the next three departures, the source line, every empty state), without the floating card's placement rules. Boards 6 and 7 no longer describe the phone; boards 3 and 4 still describe the desktop.
- **The sheet rises to show it.** A pick with the sheet at peek raises it to half; at half or full it stays where it is and the body scrolls to the card. This replaces "the sheet lowers to its peek on a pick". At peek the glance is the station's two lines: its name and system, then its next departure ("Rockridge · BART" / "Millbrae 5:59 PM · in 2 min · estimated").
- **The camera keeps the mark in view**, in the part of the map above the sheet at half, with a Glide whose length follows the distance.
- **Back.** The card's head has a real Back button ("Back to the map as it was", 44px) beside Close. Back closes the card, Glides the camera to the centre, zoom and bearing it had before the pick, and returns the sheet to the height it had. Close closes the card and leaves the camera and the sheet where they are. The view to go back to is kept only for the pick that is open; picking a second station from the first keeps the first view, so Back always leaves the run of picks where it began.
- **The phone's own Back.** A pick made on a phone adds one history entry (`history.pushState`), so the system's Back gesture or button does what the card's Back does and doesn't leave the map; a second pick replaces that entry. Today every address change is `replaceState` and Back leaves the map (`docs/map.md` › Pages and shortcuts); this is the one exception, and from 900px nothing changes.
- **One pick at a time** now also shares one place in the sheet: a picked train's card and a picked station's card never show together.

**What `main` has gained since the brief was written (#244), which the brief now uses:**
- The page's network carries each station's lines (`PageStation.on`), so the card's "BART · 1 line" needs no new count in `server.ts`.
- Each line's stops are in `/map/network.json` (`PageLine.stops`), so the Stations list needs no file of its own.
- The Stations list exists (`pane/SystemStations.tsx`), with one system on. Its buttons bring a stop to the middle of the map; WP25 makes them pick it. For a system that is on with others, the keyboard's way to its stations is to switch the others off; the status line under the cards already says how.

## 3. The phone's sheet (new → WP27)

**(owner, 2026-12-07)** "the current Systems x of 6 button does not close the bottom pane on the phone after opening it; Refine the bottom pane sheet in general for better UX."

**Today.**
- The Systems button (`apps/web/src/islands/BayMap.tsx` › `toSystems`) always sets the sheet to half and moves focus to the systems' heading. Pressed again it does the same, so nothing closes.
- The sheet's height changes only by its handle, a button that steps peek → half → full → peek (`packages/ui/src/components/Sheet/Sheet.tsx`). **It can't be dragged**, which is what a rider's thumb tries first, and going from half back to peek takes two presses, by way of full.
- The move to full doesn't animate (#239), and at peek a keyboard walks links that aren't visible (#241). Those two have their issues and stay there.

**So (call).** The owner named one fault and asked for the rest in general; these are the author's proposals for "the rest", each small and each testable.

1. **The Systems button is a toggle.** `aria-expanded`, `aria-controls` the sheet. Closed, it opens the sheet to half at "On the map" as now. Open at the systems (the sheet at half or full with the systems' heading in view), it lowers the sheet to peek and keeps focus on itself. If the sheet is up but showing something else, it brings the systems into view and stays expanded.
2. **The handle can be dragged.** A drag on the handle or the header follows the finger and, let go, settles on the nearest of the three heights (by where it is and how fast it was moving), with the Doors motion from there and its reduced-motion twin. The handle stays a button that steps, so nothing depends on the drag (WCAG 2.5.7). Only the handle and the header drag; the body scrolls as it does now.
3. **The handle's step goes to the nearer height.** peek → half → full, then full → half → peek: the step remembers its direction, so half to peek is one press when the rider is on the way down. Its name still says the next step.
4. **Using the map lowers a half sheet out of the way when it must.** A tap on the empty map with the sheet at half or full lowers it to peek. Dragging or pinching the map at half leaves the sheet alone.
5. **The body starts at its top** when what it shows changes: Bay to an Area, a new pick. A height change alone keeps the scroll.
6. **The sheet says its height.** One polite status when it changes by a drag or by the Systems button ("Sheet half open", "Sheet closed to its two lines"), since those don't move focus; the handle's own press already changes its name.

**Open.** Whether half should fit its content when that is shorter than half the screen (a picked station's card is). Not built here; say in the handoff how it looks.

## 4. Now: the picker, and one train once (#169 and #167 → WP28)

**(owner, 2026-12-07, on #169)** "Ignore the script budget for now, raise it and we shall circle back to it later."

**(owner, 2026-12-07, on #167)** "I think it's better to not repeat it."

**Today.**
- Now's desktop Plan a trip card (`apps/web/src/pages/index.astro`, `.plan-form`) and the saved-trip form (`islands/SavedTripIsland.tsx`, `Empty`) choose stations with native selects; Plan and Timetable use the kit's StationPicker. The design for both is on the StationPicker canvas, board 13, "The three places it lives" (`docs/design/station-picker/`).
- The budget in question is the roadmap's D2: no page's first script grows by more than 2 KB (3 for motion). `pnpm check` enforces only the 70 KB ceiling, and Now is about 31 KB, so nothing fails; the rule was a promise, not a gate.
- At 1440×900 the hero's train (the 526 at 6:20) is also a row of the board beside it (`islands/NowDeskIsland.tsx`, the board's `slice(0, 4)`). `docs/handoff/once-and-brand.md` says each departure appears once.

**So.**
- **#169 is built**, both places, and Now may grow by what the two closed fields cost (about 3.2 KB gzip by the issue's estimate). The PR reports Now's first script before and after; D2 is marked relaxed for this change in `docs/roadmap.md`, and one issue is opened to come back to Now's script.
- **#167: the board leaves out the hero's train** and shows the next four after it. The spec allowed a repeat that adds something, and the board's row does add the train's destination ("to San Jose Diridon"); the owner prefers "one fact once" held without that exception. The handoff was right and the code changes. If the destination is missed, the hero is where it goes.

**Not cut here.** Reversing direction with motion (boards 15 to 21) shares the station bar but still waits on two of its three questions (Now's hero reverse button, the arrows' half turn).

## 5. The release check waits (#72)

**(owner, 2026-12-07)** "let there be substantial work to be designed first."

The Design System publish, canvas parity and the spec fold-back stay held. WP6 follows the map's remaining packages (WP24 to WP27) and whatever is designed next; nothing republishes the Design System before it.
