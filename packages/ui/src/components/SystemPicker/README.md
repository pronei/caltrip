A region's transit systems as links, one of them the page's own: a row of chips on desktop, a list of rows in the phone's sheet.

A `<nav>` named by `label` ("Transit system") around a `<ul>` of plain `<a href>`: each system is a page, so there is no state, no callback and nothing to hydrate. Pass `items` in the order to show them (`system`, `name`, `href`, and for rows a `note`), and `current`, the system whose page this is; its link has `aria-current="page"`.

`chips` (the default) are 44px pills that wrap: the vehicle on a 28px tile, then the name. The current one has a 2px `ink` edge, heavier type and a check. `rows` are at least 60px tall, the name over its `note` ("6 lines · 50 stations"), a chevron at the end; the current one has a `surface-2` ground, and a check with the word "Showing" where the others have the chevron. Neither rests on colour. Caltrain and Regional rail share a vehicle, as do VTA, Muni and SacRT, so the name always sits beside the tile.

The mark is SystemTile, which a heading or a button that names the system beside it can use alone.

Motion is Roll on the ground under a mouse; reduced motion changes it at once. Tokens: `ink`, `ink-2`, `ink-3`, `surface`, `surface-2`, `border`, `link`, `system-bart`, `system-vta`, `system-muni`, `system-ferry`, `system-rail`, `system-sacrt`, `radius-control`, `radius-pill`, `target`, `dur-roll`.
