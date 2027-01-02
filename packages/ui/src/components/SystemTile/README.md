A transit system's mark: its kind of vehicle on a tile in the system's colour, never an agency's logo.

The vehicle is `KIND_ICON`'s, in `surface` on the system's map colour (Caltrain's is `ink`). `size` is 32 (the default) beside a heading or two lines of words, 28 in SystemPicker's chips, 24 in a list's row or as a Chip's `leading`, and 20 for a system named in passing, such as where a rider can change. The corner is 9px at 32, 8 at 28 and 6 below.

It is hidden from a screen reader, and Caltrain and Regional rail share a vehicle, as do VTA, Muni and SacRT: always put the system's name beside it, on screen or as `.ct-sr` text.

```tsx
<SystemTile system="bart" size={24} /> <span className="ct-sr">BART:</span> Embarcadero
```

Tokens: `ink`, `surface`, `system-bart`, `system-vta`, `system-muni`, `system-ferry`, `system-rail`, `system-sacrt`.
