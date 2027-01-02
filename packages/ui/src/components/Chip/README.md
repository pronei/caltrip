# Chip

A small pill-shaped button that chooses a line or switches a filter, led by a dot in a line's own colour when it has one.

A real `<button type="button">`, 36px tall in a 44px hit area (rows 8px apart meet and never overlap), `radius-pill`, 14/20 700 in the sans face, `border` on `surface`.

- **`color`**: a line's own colour. A 14px dot leads the chip, cased 1.5px in `ink` so pale and dark colours hold in both themes. Leave it out for a filter. No word ever sits on the colour.
- **`count`**: after the label, in the mono face with tabular figures, `ink-3`. It is appended to the accessible name: "Delays, 3".
- **`leading`**: a mark in place of the dot, such as a SystemTile at 24 for a transit system's chip. It is decorative: the label names it.
- **`detail`**: a few words after the count, in `ink-2`: "4 of 6 lines", or why the chip is disabled. Appended to the accessible name after the count.
- **`trailing`**: a glyph after the check, hidden from a screen reader: a chevron where a press also opens something. Say what it means in `name` ("…, switches shown").
- **`name`**: the accessible name where it is longer than the label ("BART Green line, shown"). Begin it with the label's words, so a rider who says what they see reaches it. A count or detail it already says isn't said twice; keep them in the order they are seen ("BART, 50, 4 of 6 lines, switches shown"), so the name holds the chip's visible words (WCAG 2.5.3).
- **`pressed`**: given, the chip is a toggle with `aria-pressed`, and the state is told by shape, never by hue (board 27 of `docs/design/lines-view/`):
  - pressed: an `ink` border, 1px and 1px more inside; the dot filled; a 14px check after the label.
  - not pressed: a dashed border, `ink-2` words; the dot hollow, ringed in `ink-3`.
  Left out, it is a plain action chip with no `aria-pressed`: solid border, filled dot, no check. The Lines view's strip and station card use these to choose a line.
- **`disabled`**: dashed on `surface-2`, `ink-3` words, the dot at 0.45; it cannot be pressed.
- Hover: `surface-2` and an `ink-3` border (a pressed chip keeps its ink border). Focus: the 3px `link` ring, 2px off.
- A press Rolls its ground, border and words (180 ms, `dur-roll`); under reduced motion it changes at once.

```tsx
<Chip label="Green" name="BART Green line, shown" color="#339933" pressed={on} onPress={() => setOn(!on)} />
<Chip label="Red" name="Show Millbrae on the BART Red line" color="#ff0000" onPress={choose} />
<Chip label="Delays" count={3} pressed={filter === "delays"} onPress={() => setFilter("delays")} />
<Chip label="BART" name="BART, 50, 4 of 6 lines, switches hidden" count={50} detail="4 of 6 lines" leading={<SystemTile system="bart" size={24} />} pressed={on} onPress={choose} />
```

Group chips in an element with `role="group"` and a name ("BART lines on the map"), wrapping 8px apart. Tokens: `surface`, `surface-2`, `ink`, `ink-2`, `ink-3`, `border`, `link`, `target`, `radius-pill`, `font-sans`, `font-mono`, `dur-roll`, `ease-roll`.
