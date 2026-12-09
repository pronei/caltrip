# Design handoff: a station picker for Plan a trip

For Claude Design, working in the Caltrip Design System (https://claude.ai/artifact/WS6jHvPxkWhoULNWvfQMxd). The system is read-only and code-synced: design against its tokens and components, and hand back specs and states, not edits to the published system.

## The ask

Design one component, **StationPicker**, that replaces the native `<select>` wherever a rider chooses a Caltrain station, starting with the From and To fields on Plan. It should make choosing a station feel like reading the line, not scrolling an alphabet-less list of 31 names in a system menu.

## What exists today

The origin/destination bar is `apps/web/src/components/StationBar.tsx`: a card with **From**, a round **swap** button and **To** on one row at every width, each field a native select 44px tall, 16px bold, `radius-control`, with a small label above. Under it sits one line ("Leaving now · 5:57 PM"). The same bar is used on Timetable. Two more places use bare native selects for the same job: the "Plan a trip" card on desktop Now, and the edit-saved-trip dialog on Now.

What is wrong with it:
- The open list is the operating system's: it ignores both themes, the type, and everything Caltrip knows about the line.
- 31 stations in line order with no landmarks. A rider looking for "Lawrence" scrolls and reads.
- It can't say anything about a station: its zone, whether Express trains stop there, that Stanford has no regular service, that a South County station has no direct train to the other end.
- It can't use what the app already has: the rider's saved trip, their nearest stations ("Use my location" on Stations), or place search ("stanford", "94301", "sfo" already resolve to nearest stations on Stations).

## Who and when

A rider on a phone, often one-handed, often walking to a platform. They pick two stations and want trains. Most riders pick the same handful of stations every time; some are visitors who know a place name, not a station name. On desktop it is a mouse-and-keyboard control in a form.

## What the picker must do

1. **Closed:** look like a field in the bar (label above, station name, a chevron), 44px minimum, fitting two side by side with the swap button at 390px. Long names ("South San Francisco", "San Jose Diridon") must not break the row.
2. **Open on a phone:** a bottom sheet (the kit has `Sheet`), not a floating menu. **Open on desktop (from 960px):** a popover anchored to the field.
3. **The list is the line**, San Francisco at the top to Gilroy at the bottom, the order riders know. Consider drawing the line itself down the left edge (the kit has `RouteMark` and `LineStrip` with station ticks, larger for Express stops) so position on the line is visible, with fare zones 1 to 6 as quiet section marks.
4. **Type to narrow.** A field at the top filters stations as the rider types. Decide whether place names also resolve here ("stanford" offers Palo Alto, 0.9 mi) or whether that stays on Stations; say which and why.
5. **Shortcuts above the line, only when they exist:** the rider's saved trip's two stations; "Near you" after the rider taps a location button (never asked for automatically). No "recent" list unless you can justify storing it.
6. **What each row can carry** (pick what earns its place; a row is not a card): the name; Express stop or not; zone; "your other end" on the station already chosen in the other field; "no regular service" on Stanford; "change at San Jose Diridon" on stations with no direct train to the other end.
7. **Choosing the other field's station swaps the two.** That rule exists today so origin and destination never match. Show it, don't hide it: the row for the other end should say what tapping it will do.
8. **Swap** stays a 44px button between the fields.

## Rules from the system (non-negotiable)

- **Tokens only** for colour, type, spacing, radius and shadow. Two themes, Daylight and Railroad Earth; design both.
- **`signal` (Caltrain red) has three jobs only:** Express service, the primary action, the now line. It is not a selection colour and never means error.
- **Colour never carries meaning alone.** Express, selected, unavailable: each has a word or a glyph as well.
- **Type:** Archivo for everything read; Overpass Mono with tabular figures for anything scanned (zone numbers, distances, fares).
- **Touch targets at least 44px;** text 4.5:1 on its ground in both themes; field text 16px so iOS does not zoom.
- **Real elements.** It must be buildable as a button that opens a listbox or dialog with proper labels, full keyboard use (arrows, Home, End, type-ahead, Escape returns focus to the field) and a visible focus ring.
- **Motion** uses the system's verbs: the sheet or popover Arrives and Departs, the selected name Rolls; nothing bounces; every animation has a reduced-motion twin. Figures never fade.
- **No agency logos or wordmarks.** The Caltrip mark is the only mark.
- **One fact once.** Don't repeat on a row what the field or the page already says, and don't add content to fill the sheet.
- **Without script it is still a native select** in a GET form with a "Show trains" button. Design the picker as an enhancement of that, and show the no-script state.
- **Weight:** Plan's whole first script is about 25 KB. The picker should be buildable in roughly 2 KB of script, so no virtualised lists, no fuzzy-search library, no map.

## States to design

Closed (empty is not possible: there is always a pair); focused; open with nothing typed; open with a filter and matches; open with a filter and no match; a row hovered, focused, selected, and "your other end"; Stanford (no regular service); a no-direct-train station; "Near you" before asking, asking, found, refused; loading is not a state (the 31 stations are in the page).

## Sizes and themes

390×844 (sheet) and 1440×900 (popover), each in both themes. Also show the bar inside the three places it lives: Plan/Timetable's bar, desktop Now's "Plan a trip" card, and the edit-saved-trip dialog (a picker inside a dialog: say whether it nests a sheet or expands in place).

## Hand back

- The component as a Design System card: every state above, named, in both themes.
- One screen of Plan at each size with the picker closed and one with it open.
- A short spec: measurements in tokens, the keyboard map, what a screen reader hears when the field is focused, opened, and a station is chosen, and the motion for open, choose and close.
- The decisions you made on the open questions below, each in a sentence.

## Open questions for you to settle

1. Does the line drawing earn its place at 390px, or is a plain grouped list clearer?
2. Do place names resolve inside the picker, or does it link out to Stations' search?
3. Are zones worth showing here? The fare appears on Plan after both ends are chosen.
4. One sheet for both fields (From then To in one flow) or one sheet per field?
5. On desktop, is this a popover listbox or a combobox the rider types straight into?

## Facts you can rely on

31 stations in six fare zones, San Francisco to Gilroy. Express stops are flagged in the data. Stanford is event-only and has no trains in the published schedule. Capitol, Blossom Hill, Morgan Hill, San Martin and Gilroy (South County) connect with the rest of the line at San Jose Diridon. Anything else you want to show about a station (parking, elevators, bikes) has no data behind it today: don't design for it.
