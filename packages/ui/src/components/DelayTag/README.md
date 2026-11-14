How late a train is right now: "+4" in `late-ink`, or a check icon with "On time" in green.

Delays come only from the 511 live feed, so with no `minutes` and no `onTime` the tag renders nothing (the schedule alone cannot say a train is on time). `minutes` of 0 or less is on time. The late form is 12px/800 "+4" with hidden text " minutes late"; the on-time form always pairs the check glyph with the words, so neither relies on colour. In dense tables `compact` keeps the check glyph and moves the words into hidden text. Tokens: `late-ink`, `good-ink`, `font-sans`. Place it right after the TimeDisplay it qualifies (DepartureRow, the SavedTrip train line, Timetable). Do not use it for early running or cancellations: those need an AlertCard with words.


When `minutes` changes between two late values the figure slides 8px: from below when the train gets later, from above when it recovers. It never animates the first live value or the swap to and from "On time", and it does nothing under reduced motion.
