# The systems and the regions: the bar on Now, a page for each system (`/systems/<id>/`), a region's home (`/sac/`)

Shared rules: [`../screens.md`](../screens.md).

## A region is a setting

`lib/region.ts` makes one object per built region, from the data registry and one row of settings: its name, its prefix (none for the Bay, `/sac` for Sacramento), its box, its systems in order, its main railway or none, the systems it has stop times for, the screens it has, its files, what it has (`live`, `search`, `linesView`) and whether it is **listed**. A page finds its region by its address (`regionAt`) and asks what the region has. No shared screen tests a region's id. An island gets the object, or what it needs of it, as props. What is read from the region's files at build time is in `lib/region-network.ts`, which no island imports.

- **Pages.** A region with a prefix has its pages from `pages/[region]/…`, thin files over the components the Bay's pages use.
- **The header** has a tab for each screen the region has, inside its prefix, and search where the region has it. Sacramento: Now, Stations, Map.
- **Unlisted** (Sacramento, until the owner flips `listed` in `lib/region.ts`): its pages carry `noindex`, keep nothing on the device, and no other region's page names them. With one region listed there is no switch and no label.
- **Both states are built by `pnpm build:e2e`:** `dist/` as it ships, and `dist-listed/` with `LIST_REGIONS=sac`, which `e2e/regions.spec.ts` serves itself. `LIST_REGIONS` is for that build only.

## Addresses

`/` is Caltrain's page. The other five are static pages under the Now tab: `/systems/bart/`, `vta`, `muni`, `ferry`, `rail`. Order and names are the network's (`SYSTEMS`, `SYSTEM_NAME`). `lib/system.ts` has each address (`systemHref`), the facts in words (`systemFacts`), the region and the storage key.

## The choice kept on the device

`components/SystemStore.astro`, an inline script in the head, keeps the last system in `caltrip.system`. Three rules:

1. **Another system's page stores itself.**
2. **`/?system=caltrain` stores Caltrain and stays.** It is Caltrain's address in the bar on every page, and on links that speak of a Caltrain trip (Ride's "← Now", the 404's). The `#rang=` a tap on a reminder opens does the same, and so does a tap that finds Now already open (`islands/useReminder.ts`).
3. **`/` with nothing after it goes to the system stored**, before first paint, when that is one of the five by name. Any query or hash keeps the rider here: `?trip=none`, `?at=…`. So does a stored value that is no system, or storage that is blocked.

The Now tab, the brand link and the map's home arrow point at `/`, so they follow the choice.

**The region comes first**, in `caltrip.region`, once two are listed. Every page of a listed region keeps its region (`components/RegionStore.astro`, in the head). A bare `/` goes to the region kept when it is another listed one, and only otherwise to the system kept. A link to the Bay from another region is `/?region=bay`, which keeps the Bay and stays on Caltrain's Now. A region with a prefix neither reads nor writes `caltrip.system`.

## The bar

`components/SystemBar.astro`, on Now and on each system's page, in a `.frame` of its own.

- **From 960px:** "Bay Area", "Los Angeles and San Diego come next.", and the six systems as chips (kit SystemPicker). The region is text: no heading, no control.
- **With two regions listed the region's name is the switch** (`RegionSwitch.astro`): a disclosure listing the regions as links, the unbuilt ones as "Coming later" and not links. Escape or a press elsewhere closes it. On a phone the same links stand under the systems in the sheet, then titled "Region and transit system". Every page with the site's header also has the region's name beside the mark, a link to the region's home.
- **A region of one system** has no chips and, with no switch, no button.
- **On a phone:** one button with the page's system and "Bay Area · 1 of 6 systems". It opens the kit's Sheet at full height, "Transit system", with the six as rows, each with its facts, and "Coming next". The Sheet is a lazy chunk, asked for when a finger or the focus reaches the button; if it can't load, the same rows open under the button.
- **Without script:** a phone shows the region and the chips, and no button.

A system's mark is its vehicle on a tile in its colour (SystemTile), never a logo.

## A system's page

One card, the same for all five: the tile and the name (`h1`); how many lines and stations ("12 routes · 15 terminals" for ferries, "stops" for Muni); the live line; its lines, each beside a swatch in its own colour; links to `/map/` and `/map/lines/`; and what Caltrip lacks: "Caltrip has no departure times, fares or saved trips for BART yet. Plan, Timetable and Stations cover Caltrain."

- **Counts and lines** are `network.json`'s, read in frontmatter. The file is in no script.
- **The live line** (`islands/SystemLiveIsland.tsx`) reads the `network` view in the words of the map's system card (`baymap/cardWords.ts`), without the card's "On ·". It says "Getting live data…" while connecting, "Live data hasn't reached the page yet" when the service doesn't answer, "No live data right now" when it has none. This device's old copy and a view over 10 minutes old are not said as now, and a count left standing by a lost connection ends "not current". Its height is held from the first paint (one line, two on a phone), so an answer moves nothing. Without script it isn't shown.
- **It is an overview, not a board.** Stop times are published here only for ferries and regional rail ([`../data/network.md`](../data/network.md)).

## A region's home without a main railway: `/sac/`

The same page (`components/SystemPage.astro`) for the region's first system, with the bar over it. Where the region has the system's stop times it says so: each line with its two ends, a link to every station, "Scheduled departures are under each station, in Stations. Caltrip has no live data, fares or trip planning for SacRT yet.", and the source with the feed's dates. Lines, ends and counts are counted from the region's files at build time. It has no live line, since nothing live is read for it.

Offline, a system's page is kept once visited. One never visited falls back to `/timetable/`, as any page does. In a region with a prefix the fallback is its home, then `/timetable/`.
