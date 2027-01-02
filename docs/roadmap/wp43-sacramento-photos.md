# WP43 Sacramento's station photos

Labels: `screen`, `data`, `a11y`. Branch: `thread/sacramento-photos` from `main`. Agent: Claude Opus 5.6 at medium (owner, 2027-01-02); it must be able to look at pictures. Issue: #309.

You are one thread giving Sacramento's stations their photos: the photo tool takes a region, and each of the 55 stations gets a picture from Wikimedia Commons where one serves, looked at and described by you. Read `CLAUDE.md`, [`docs/facts.md`](../facts.md) › Station photos, [`tools/photos/README.md`](../../tools/photos/README.md), and the design [`docs/superpowers/specs/2027-01-02-regions-design.md`](../superpowers/specs/2027-01-02-regions-design.md) › Station photos.

**Depends on:** WP42 merged (the station page's place for a photo).

**Know before you start:**

- The rule: the lead picture of the station's Wikipedia article if it shows the station; otherwise the newest sharp picture in its Commons category. Licences taken: public domain, CC0, CC BY, CC BY-SA. No picture whose subject is a recognisable person. A train in its operator's colours may be in it.
- Nothing is chosen by a script. Open each candidate, judge it, and write its alt text from what it shows.
- `pnpm photos` needs no key, asks Commons one request a second, and stops when Commons asks it to slow down. Wikimedia asks automated clients for a contact; the tool runs by hand without one until the owner says which to use.
- Today the list is `tools/photos/stations.json` by Caltrain's station ids plus one BART entry, and the tool writes `apps/web/src/stations/photos.json` (14.5 KB) and one 960 × 540 WebP per station, at most 140 KB.
- Expect gaps. Many SacRT stations may have no article or no picture that serves.

## What to build

1. **The tool by region:** it takes a region's station ids, and a region's photo list reaches only that region's pages.
2. **Sacramento's pictures:** for each station, find the candidates by the rule, look at each, and list the one that serves with its alt text and, where the crop needs it, a focus point. A station with none is left out.
3. **The pane and the page** show a Sacramento station's photo and credit where it has one, and start with its name where it doesn't.
4. **A table in the handoff:** the 55 stations, which have a picture, and for each that doesn't, why.
5. **Docs, `pnpm verify`.**

## Rules that hold

- The house rule on photos, unchanged, for every picture.
- The credit is "Photo: *author* · *licence, year* · Wikimedia Commons · cropped", as today.
- The Bay's scripts don't grow: say `/stations/`'s script size before and after.
- No request to Commons carries the owner's name or address.
- To take one down stays one deleted entry and one run of the tool.

## You own

- `tools/photos/**`; `apps/web/public/stations/photos/` (Sacramento's pictures); the photo list the tool writes
- The photo lines of `lib/stationPane.ts`, the pane and the station page
- `docs/facts.md` › Station photos, `tools/photos/README.md`, `docs/handoff/sacramento-photos.md`, your row in `docs/roadmap.md`

Not yours: the 32 pictures already chosen; `apps/web/src/baymap/**`.

## Done when

- [ ] `pnpm verify` green; `pnpm --filter @caltrip/photo-tools check` passes on every new credit and file.
- [ ] Every listed picture was opened and looked at, and its alt text says what a rider would recognise the place by.
- [ ] The PR says how many of the 55 have a picture and links the handoff's table.
- [ ] `/stations/`'s first script is no larger; the figure is in the PR.
- [ ] The owner has looked at the set on the PR's Pages preview. Ask on the issue, and fix what they strike.

PR titled "Stations: photos for Sacramento's stations".
