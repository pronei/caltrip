A train number in a colour-coded box, so a column of trains reads as service type at a glance.

Use in the timetable's Train column, on departure boards and beside train markers on the live map (`size="sm"`). The colour matches ServiceBadge exactly: red Express, teal Limited, surface-with-ring Local, grey when `departed`. Always pair a table or map that uses chips with the Legend component, and never rely on colour alone: the chip carries the service as hidden text ("Express train 526"). The number is set in Overpass Mono with tabular figures so columns align.

`signal` draws a Signal ring (the 1.6 s pulse, in `signal`) round the chip in the last two minutes before departure and while boarding. The ring is a hidden decoration over the chip's own box that grows to 1.4 times its size, so the chip never changes size or clips; it is always beside the row's words (the countdown, "Now" or "Boarding"), never on its own, and it is omitted under reduced motion and once `departed`.
