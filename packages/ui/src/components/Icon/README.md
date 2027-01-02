Stroke icons on a 24px grid with a 1.8 stroke and round caps, limited to the ones the screens need.

The set: clock, route, list, pin, alert, check, chevron-down, chevron-right, arrow-right, arrow-swap, bell, search, globe, download, bike, elevator, parking, wifi, back, north, close (clear and dismiss buttons in Search, Sheet and Toast), map (the TabBar's Map destination), layers (the map's Systems button) and the four vehicle kinds below. `size` is 24 (tab bar, standalone), 20 (inside Button and inputs) or 16 (inline with 13–15px text); 17, 19 and 28 are for the vehicle kinds, 28 when one stands alone. Icons draw in `currentColor`, so they take the text colour around them; there are no colour tokens of their own. Leave `label` out when a visible word travels with the icon (it is then `aria-hidden`); give it a `label` only when the icon stands alone and is not inside a control that already has an `aria-label`. Colour or an icon alone never carries meaning: pair a status glyph with a word. Do not add filled or multi-colour icons, agency logos, or new names without a screen that needs them; never use an icon as a bullet.

## Kinds

Four vehicle glyphs say what kind of vehicle a system runs, told apart by shape rather than colour. `KIND_ICON` maps each `SystemKey` to its kind.

- `commuter-train`: a two-deck commuter train. Caltrain and Regional rail.
- `metro-train`: a wide metro car. BART.
- `light-rail`: a light-rail car under its overhead wire. VTA light rail, Muni Metro and SacRT light rail.
- `ferry`: a ferry on the water. Ferries.

Each is a kind of vehicle drawn for Caltrip, not any agency's logo, wordmark or livery, and none may be redrawn to resemble one. A kind names a vehicle, not a system: put the system's name beside it wherever a rider reads it.
