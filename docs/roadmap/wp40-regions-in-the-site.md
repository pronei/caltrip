# WP40 Regions in the site: the setting, the switch and Sacramento's home

Labels: `screen`, `kit`, `a11y`, `perf`. Branch: `thread/regions-in-the-site` from `main`. Agent: Claude Opus 5.6 at high (owner, 2027-01-02); the Bay must come out unchanged, which wants care. Issue: #306.

You are one thread giving the site its regions. A region becomes one object that shared screens read; a new region lives under its id; the bar on the home page becomes the region switch; and Sacramento gets its home at `/sac/`, unlisted. Read `CLAUDE.md` (Component rules, Data honesty), the design [`docs/superpowers/specs/2027-01-02-regions-design.md`](../superpowers/specs/2027-01-02-regions-design.md) › A region as a setting, Addresses and the region switch, Sacramento's home, Offline and the checks, and Anti-goals.

**Depends on:** WP39 merged (Sacramento's network file and the registry's built systems per region). WP41 starts after you and builds Sacramento's Stations on your region object.

**Know before you start:**

- The switch's place already exists: `components/SystemBar.astro` names the region ("Bay Area", "Los Angeles and San Diego come next.") from `lib/system.ts › REGION`, and on a phone opens `islands/SystemSheetIsland.tsx`.
- `components/SystemStore.astro` already sends a bare `/` to the system chosen last. The remembered region follows the same pattern, and comes first.
- `pages/systems/[id].astro` is the page each Bay system other than Caltrain has. Sacramento's home is that page for `sacrt`.
- `/` loads 43.6 KB of first script against a 45 KB limit. The switch has about 1.4 KB.
- `layouts/Base.astro`, `pages/sw.js.ts` and `scripts/script-size.mjs` each match on `/map` or on root paths.
- About 18 files read the global `SYSTEMS` list. It keeps meaning the Bay's six; you don't move those screens.
- The kit's `TabBar` already takes `hrefs`; `SiteHeader.astro` doesn't pass them.

## What to build

1. **The region object** (`lib/region.ts`, built in Astro frontmatter from the registry and the region's files): id, name, prefix, box, systems in order, main railway or none, file addresses, what the region has, and whether it is listed. It reaches an island only as props.
2. **`sacrt` in the tables and the kit, each kit change in its own commit:** `SystemId` widens; every table keyed by system gains its row; the kit's system key, glyph (a tram) and a colour token chosen to pass contrast in both themes.
3. **Prefixed addresses from one page file.** `/sac/` and the later `/sac/…` pages come from the same page code as the Bay's; the header's tabs for a region are the screens it has (Sacramento: Now, Stations, Map), linked inside its prefix.
4. **Sacramento's home:** the system page for SacRT with the region bar above it: its two lines with their ends, its station count, links to its Stations and map, what Caltrip doesn't have for it, and the source with the feed's dates.
5. **The switch and the label,** shown only when two regions are listed: the bar's region name lists the regions as links (unbuilt ones named as coming, not links); every page of every region carries a region label beside the Caltrip mark that links to the region's home. With one region listed the Bay's pages are exactly today's.
6. **The remembered choice:** kept on the device; a bare `/` sends a rider on only to a listed region; the Bay's link from another region names the Bay so it isn't sent back.
7. **Unlisted regions:** their pages carry `noindex`, store nothing and aren't offered.
8. **The rules that match on paths:** the layout's map detection, the service worker's kept paths and `script-size`'s map limit follow a region's prefix; `qa:browser` gains `/sac/`.
9. **A test build that lists Sacramento,** so both states are tested.
10. **Docs, pictures, `pnpm verify`, `pnpm ds:build`.**

## Rules that hold

- No shared screen tests a region's id, and no new `system === "caltrain"` test is added. A screen asks what the region has.
- Nothing may assume one system per region or one region per system. A made-up region with two systems and no main railway, labelled a fixture, is in the unit tests of the region object and the home.
- With Sacramento unlisted, every Bay page is the same before and after: HTML apart from hashed asset names, and pictures at both sizes in both themes.
- `/` stays under 45 KB gzip first script and no Sacramento data is in any Bay page's script. Say the figures before and after.
- Real elements, 44px targets, focus visible; a region is told by its name, never by colour alone.
- Every count on Sacramento's home is counted from its data at build time; a count of trains running names its source.
- Never SacRT's logo or wordmark.

## You own

- `apps/web/src/lib/region.ts` and its test (new); `lib/system.ts`; `components/{SiteHeader,SystemBar,SystemStore}.astro`; `islands/{SystemSheetIsland,SystemLiveIsland}.tsx`; `pages/systems/[id].astro` and Sacramento's home page; `layouts/Base.astro`; `pages/sw.js.ts`
- `apps/web/scripts/{script-size,qa-browser}.mjs`; `apps/web/e2e/regions.spec.ts` (new)
- `packages/data/src/core/registry.ts` (the widening only); one row for `sacrt` in each table keyed by system, wherever it is
- `packages/ui/src/tokens/tokens.json`, the kit's system key, glyph list and `SystemTile`/`SystemPicker` as far as the new row needs, with README and `preview.html`
- `docs/screens/{now,systems}.md` (the home, the bar and the header), `docs/handoff/regions-in-the-site.md`, your row in `docs/roadmap.md`

Not yours: `apps/web/src/stations/**`, `apps/web/src/baymap/**` and `islands/BayMap.tsx` beyond a table row; `tools/**`; `services/live/**`.

## Done when

- [ ] `pnpm verify` green; `pnpm ds:build` green; `pnpm qa:browser --routes /,/sac/` green at both sizes in both themes.
- [ ] With Sacramento unlisted: each Bay route's picture before and after matches, and the PR shows them.
- [ ] In the test build that lists it: the switch lists both regions on the home bar and the phone's sheet; the label shows on every page; a bare `/` goes to `/sac/` after Sacramento was chosen, and the Bay's link brings the rider back and keeps them.
- [ ] `/sac/` carries `noindex` and is in no link on a Bay page while unlisted.
- [ ] `pnpm --filter @caltrip/web size`: `/` and `/sac/` under 45 KB; figures before and after in the PR.
- [ ] Axe (WCAG 2.2 A/AA) clean on `/sac/` and on `/` with the switch open, both themes.
- [ ] A search of the files you changed finds no test of a region's id.
- [ ] Checked on the PR's Pages preview: `/sac/` on a phone.

PR titled "Regions: a region as a setting, the switch, and Sacramento's home". Don't republish the Design System.
