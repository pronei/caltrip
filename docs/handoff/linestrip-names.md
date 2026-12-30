# Handoff — `linestrip-names` thread (WP36, #286)

## Shipped
- `packages/ui/src/components/LineStrip/LineStrip.tsx`: Express stops join the end of the labels the strip tries to place, after alerts, the rider's stations, the terminals and "Your trip". One with no room is left off.
- For San Francisco to Palo Alto at 1144px it adds 22nd Street, Millbrae, Hillsdale, Mountain View, Sunnyvale and San Jose Diridon (`linestrip-names/strip-1144-light.png`, `strip-1144-dark.png`; the trains are illustrative). On Now as it is today it adds 22nd Street, San Mateo, Mountain View and San Jose Diridon (`now-1440-light.png`).
- `README.md` and `preview.html` (an instance at 1144px, light and dark); tests in `packages/ui/test/linestrip.test.tsx`.

## Deviations from the spec
The brief's step 3 says nothing else changes. Two small things did, both in the LineStrip's folder:
- **Labels sit on `surface`** (`LineStrip.module.css`). The leader to a second-row name ran through the first row's words (22nd Street's through "San Francisco"). It now passes behind them. The strip must therefore stand on `surface`, as its marks already assumed.
- **A train number's width counts its padding** (`chipWidth`). The strip laid a 42px chip out as 32px, so two numbers could touch. On a crowded stretch a number may now move to the second row, or be left off with its mark kept, where before it overlapped.
