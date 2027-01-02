# Station photos

The picture at the top of a station's pane on `/stations/`. Each is chosen by a person from Wikimedia Commons; this tool only fetches, crops and writes down what the credit needs. What is taken and why is in [`docs/facts.md`](../../docs/facts.md) › Station photos.

- `stations.json` is kept by hand: `"<station id>": { "file": "<the Commons file's title, without File:>", "alt": "<what it shows>", "focus": [x, y] }`. `focus` is optional: the point, from 0 to 1 across and down, that the 16:9 crop keeps in the middle.
- `pnpm photos` writes `apps/web/public/stations/photos/<system>-<slug>.webp` (960 × 540, at most 140 KB) and `apps/web/src/stations/photos.json`. It needs no key, asks Commons only for what changed, one request a second, and stops when Commons asks it to slow down. Run again, it goes on from there.
- `pnpm --filter @caltrip/photo-tools check` (part of `pnpm check`) tests every credit and every file without the network.

## To add or change one

1. Take the lead picture of the station's Wikipedia article if it shows the station. Otherwise take the newest sharp picture in the station's Commons category. Not one whose subject is a person who can be recognised.
2. Put its title in `stations.json` and write its alt text from the picture: what a rider would recognise the place by, in a sentence.
3. Run `pnpm photos`. It refuses a licence we don't take.
4. Look at the crop. If it cuts something off, set `focus` and run it again.
5. Commit the list, `photos.json` and the picture together.

## To take one down

Delete its entry from `stations.json`, run `pnpm photos` (it asks Commons for nothing) and commit. The pane then starts with the station's name.
