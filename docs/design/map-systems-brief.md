# Design handoff: switching systems on and off

For Claude Design, in the Caltrip Design System (https://claude.ai/artifact/WS6jHvPxkWhoULNWvfQMxd). The system is read-only and code-synced: design against its tokens and components, and hand back specs and states, not edits to the published system.

Work on the **Map pane** canvas (https://claude.ai/artifact/Ahi3UngVgHKz2qP4Yq5krJ, exported to `docs/design/map-pane/` on 2026-11-29). This brief is about one part of the map: choosing which systems it shows. It goes further than the canvas's system cards did, and keeps what they settled unless an ask below says otherwise. Read ask 4 of `docs/design/map-pane-brief.md` and the canvas's boards 33, 51, 52, 62, 63, 67 and 76 first.

## Where things stand

**Built, on the live site today:**

- **Desktop:** the pane lists the six systems, then Traffic, as rows. Each row has a swatch, the system's name, a note ("48 trains · estimated from BART's stop times", "No live data right now") and a switch.
- **Phone:** a row of six chips sits over the map (Caltrain, BART, VTA, Muni, Ferries, Rail), each pressed or not. An off chip is unfilled and its name struck through. The Area view repeats the chips under "Systems on the map".
- **Defaults:** Caltrain, BART, VTA light rail and Muni Metro start on; Ferries and Regional rail start off. A rider's choice is kept on the device, never in the address.
- **The camera:** at Bay, every switch re-frames the map with a Glide to fit the systems that are on. Once the rider has moved the map, it stays put.
- **No data this week:** a system with no lines in this week's data can't be switched on.
- **One system on changes the map's whole look.** Each of its lines takes its agency's own colour instead of the system's, and lines part 5 px apart where they share track. Its trains ride out to their own lines in those colours. Line names replace the system's name along the lines, and the row grows a key of line names. Switch a second system on and it all closes back up. Nothing tells a rider this view exists, or that one more switch ends it.

**Designed on the canvas, not yet built (WP23):**

- Each row becomes a SystemCard: glyph, name, count and source, a chevron that opens its key, and a separate switch.
- The phone's chip row becomes one Systems button in the header, which opens the sheet to "On the map".
- "On the map" has two groups: Rail and ferries, then Roads.
- The one-system view survives only as a line inside a card's key: "Each in its own colour while BART is the only system on."

**The bug behind this brief.** Regional rail alone looked broken, while Regional rail with Muni looked fine. Two faults were hiding in the one-system view:

- **No colour of its own.** Capitol Corridor publishes no colour. The data build had filled in the light theme's ink, so alone it was drawn dark on the dark canvas (1.06:1), its trains and key swatch too.
- **Mirrored offsets.** ACE's shape runs from Stockton to San José and Capitol Corridor's runs from San José north. Each line's offset is measured to the right of its own direction, so on the 35 km they share both landed in one place and one line hid the other.

Both are fixed in code (PR #214). A line with no colour of its own is now drawn in its system's token, and a line moves to the other side where it would otherwise land on another. The bug is the brief's starting point: the one-system view is a second map that riders reach by accident and nobody looks at on purpose.

## The ask

Overhaul how a rider chooses what the map shows: switching systems on and off, getting to one system and back, and what the map does in response. The owner's words: "overhaul the UX for this (for turning on/off systems)".

1. **The one-system view is chosen, not stumbled into.** Decide whether it stays what's left when the others are off, or becomes an action of its own ("Only BART", "BART's lines", a focus). Either way, the rider can tell they are in it, what it changed, and how to leave in one step.
2. **Short paths.** One action takes the rider from any state to "just this system", and one takes them back to where they were or to the defaults. Today Regional rail alone takes five taps, and on a phone they are on small chips over the map.
3. **What the map does when the set changes.** Today Bay re-frames on every switch. Decide when it should: after the rider has panned, when the system switched on is far from the view, and when the picked train's system is switched off.
4. **On, but nothing to show.** Ferries and Regional rail run mostly at commute hours. Outside them, a switch can go on to lines with no trains, which reads as broken. Say why, where the rider is looking.
5. **One system's lines in both themes.** Agency colours are fixed, and some don't hold 3:1 against the map:
   - On Railroad Earth: ACE (2.17:1), Muni L (2.69) and N (2.66), and the Richmond (1.92) and South San Francisco (2.29) ferries.
   - On Daylight: BART's Yellow (1.05), Grey (1.70), Orange (1.90) and Blue (2.92), and three ferries (Oakland & Alameda, the Water Shuttle, the Seaplane). These lean on a dark casing that Railroad Earth doesn't have.

   Design a line treatment that keeps each line recognisably its agency's colour and readable in both themes. Also decide what a line with no agency colour looks like (built today: its system's token).
6. **Shared track.** With one system on, lines that share track sit 5 px apart in id order: BART's trunk, Muni's Market Street subway, and ACE beside Capitol Corridor between San José and Fremont. Confirm or change how that reads at Bay, at Area and at street zoom, and how a picked train on a shared stretch reads.
7. **One name per system.** The chip says "Rail" and the pane "Regional rail"; likewise "VTA" and "VTA light rail", "Muni" and "Muni Metro". Settle one name per system, or a short and a long one and where each goes.
8. **Coming back.** A rider who left only Regional rail on returns to a map with no Caltrain. Decide what they see first and how they know it is their own earlier choice.

## Already settled (keep unless an ask above changes it)

1. **The SystemCard on the canvas:** hover opens its key, a click pins it, a tap or Enter toggles it, and the switch inside never opens or pins it.
2. **No chip row on the phone:** one Systems button in the header opens the sheet to "On the map".
3. **"On the map"** holds Rail and ferries, then Roads. Traffic is a layer, not a system.
4. **With several systems on,** each is one colour (its `system-*` token) with its name along its lines. Ferries are dashed and Caltrain is always `ink`.
5. **Systems are named in words** and drawn as swatches and vehicle glyphs, never as agency marks.

## Who and when

Usually a rider on a phone, one-handed, adding the one system they are changing to: BART at Millbrae, VTA at Mountain View, ACE or Capitol Corridor at Diridon, Muni at San Francisco. Sometimes someone on a desktop asking where the ferries are right now. Most visits last a few seconds, and nobody reads instructions.

## Rules from the system (non-negotiable)

- **Tokens only, in both themes** (Daylight and Railroad Earth). `signal` has three jobs (Express, the primary action, the now line). It never means "on", "only" or "selected".
- **Colour never carries meaning alone.** On and off, "only this one", and each line in the one-system view each have a word or a shape as well.
- **Contrast and size:** text 4.5:1 on its ground; lines and marks 3:1 against the map; touch targets at least 44 px.
- **Real elements:** a switch is a switch, an "only" action is a button, and the systems are one labelled group. Full keyboard use and a visible focus ring. Say what a screen reader hears when the map changes view.
- **Motion uses the system's verbs:** the lines part and close with a Glide, a switch Rolls, nothing bounces, and every animation has a reduced-motion twin.
- **Data honesty:** a count says where it came from, and a system with no live data says so.
- **Weight:** `/map/` is held to 70 KB of script and a Lighthouse budget. No new libraries.

## States to design

- **"On the map"**, in the pane and in the phone sheet at half height with the map visible above:
  - the defaults, and everything on
  - one system on, for each of Caltrain, BART, Regional rail and Ferries
  - none on, if that is allowed
  - a system on with nothing running
  - a system missing from this week's data
  - Traffic on
- **The map** in each of those at Bay, in both themes. Railroad Earth with Regional rail alone, Muni alone and Ferries alone are the views that broke or nearly did.
- **The change, frame by frame:** several systems to one, one to several, one straight to another, and each under reduced motion.
- **The phone's Systems button** when the set is the defaults, and when it isn't.
- **A returning rider** whose saved choice isn't the defaults.

## Sizes and themes

1440×900 with the pane open, and 390×844 with the sheet at half and full height, each in both themes.

## Hand back

- New and changed boards on the Map pane canvas, every state named, in both themes, with SystemCard's new states beside its existing ones.
- On the spec board: measurements in tokens, the motion, the keyboard map, and what a screen reader hears at each change.
- A sentence for each open question below, saying what you decided.

## Open questions for you to settle

1. Is the one-system view what's left when the others are off, or an action of its own? If its own, is it a mode the rider leaves, or a shortcut that sets the switches?
2. May every system be switched off, Caltrain included? What does the map say with none on?
3. When does a change of systems move the camera?
4. How do dark agency colours hold 3:1 on Railroad Earth, and pale ones on Daylight, while still looking like theirs?
5. One name per system, or a short and a long one?
6. What does a returning rider see first?

## Facts you can rely on

- **Six systems, in this order:** Caltrain, BART, VTA light rail, Muni Metro, Ferries, Regional rail (ACE and Capitol Corridor). Traffic is roads, cars only.
- **This week's lines:** Caltrain 1; BART 6 (Blue, Green, Grey to Oakland Airport, Orange, Red, Yellow); VTA light rail 3; Muni Metro 6 (J, K, L, M, N, T); Ferries 12; Regional rail 2. Capitol Corridor publishes no colour.
- **Shared track, with one system on:** each pair of BART lines that meets shares 4 to 61 km; Muni's lines share 3 to 10 km, most of it in the Market Street subway; ACE and Capitol Corridor share 35 km; ferries share their approaches to San Francisco.
- **Trains on the live map at 10:47 AM on Tuesday, Dec 1:** Caltrain 10, BART 48, VTA 28, Muni Metro 63, Ferries 10 boats, Regional rail 5. Ferries and Regional rail thin out outside commute hours.
- **How trains are placed:** Caltrain publishes positions. BART publishes expected stop times only, so its trains are always estimated. VTA light rail, Muni Metro and the ferries publish both, and Regional rail publishes positions for a handful of trains. Caltrain's and the regional positions are asked for about every minute, and BART's stop times every 30 seconds.
- **The saved choice** lives on the device (`localStorage`, `caltrip.mapSystems`), never in the address. If storage is blocked it lasts for the visit.
- **Where the switches are today:** the pane on desktop, the chip row on a phone, and "Systems on the map" on the Area view.
