A clock time set in tabular mono with a smaller sans meridiem, so "6:20 PM" scans the same way everywhere.

Pass the 24-hour `"HH:MM"` string straight from the GTFS schedule or the 511 feed (`"18:20"` renders 6:20 PM; GTFS hours past 24 wrap). `size="hero"` uses the `time-hero` style (34px) for the Now card's departure and arrival; `md` (default) uses `time` (16px) in rows and tables. The meridiem is 14px/600 with 3px of space in hero, 12px in md. `muted` switches `ink` to `ink-3` for departed trains. Tokens: `font-mono`, `font-sans`, `ink`, `ink-3`. Renders a `<time>` element. It never shows seconds and never rounds ("around 6:20" is not a time). Say where the time came from with Provenance nearby; for durations ("39 min") or countdowns ("in 23 min") use plain text, not this component.


When `time` changes the whole time slides 8px: from below when it moves later, from above when earlier. The text is the new value from the first frame, never an in-between one. It does nothing on first render or under reduced motion; the colour change to `muted` is a Roll.
