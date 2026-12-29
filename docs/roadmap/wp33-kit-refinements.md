# WP33 Kit refinements: headings, links, the active tab, shadow and corner, labels

Labels: `kit`, `screen`, `a11y`. Branch: `thread/kit-refinements` from `main`. Agent: any. Issue: #283.

You are one thread changing how the whole app looks without changing a word of it. The owner approved six refinements to the design system on 2026-12-29 (board 5 of the canvas); five are yours, across the kit and the app. The sixth, SavedTrip's inset, is WP34's, because WP34 owns that component. Read `CLAUDE.md`, the design [`docs/roadmap/now-systems.md`](now-systems.md) › The six kit refinements and Reach, board 5 in [`docs/design/now-systems/`](../design/now-systems/README.md), and the plan at the foot of this file: its tasks are your milestones, with the files, values and tests.

**Depends on:** nothing unmerged. WP34, WP35 and WP36 run beside you.

## What to build

1. **Type tokens:** headings 650, `display` and `title` -0.02em; `label` in sentence case, 13px on its 16px line, weight 500.
2. **Shadow and corner:** `shadow-card` becomes a 1px edge with a 1px shadow, the app's flat cards take it, what floats takes `shadow-sheet`; radii 10, 14 and 18.
3. **Links:** no link is blue; `ct-more` in `base.css` for a link that stands alone; `link` stays the focus ring.
4. **The active tab:** ink with a 2px rule; desktop tabs are words; the Alerts count survives without its icon.
5. **The sweep:** capitals and 800 written by hand on a label or a title, in the files the plan lists.
6. **Docs, pictures, `pnpm verify`.**

## You own

- `packages/ui/src/tokens/`, `packages/ui/src/base.css`, every component under `packages/ui/src/components/` **except** `SavedTrip/`, `LineStrip/` and `SystemPicker/`, `packages/ui/BRAND.md`, `packages/ui/test/tokens.test.ts`, `tabbar.test.tsx` and `style-rules.test.ts` (new)
- `apps/web/src/styles/app.css`, the CSS under `apps/web/src/baymap/`, every `apps/web/src/islands/*.module.css` **except** `SavedTripIsland` and `NowDeskIsland`, the style block of `apps/web/src/pages/stations/[id].astro`, `apps/web/scripts/icons.lock.json` and what `pnpm --filter @caltrip/web icons` rewrites under `apps/web/public/`
- `docs/kit.md` where it states one of these values, the READMEs of the components you change, `docs/handoff/kit-refinements.md`, your row in `docs/roadmap.md`

## Lines you share

- **With WP34:** the `.more` rule and the `more` class on four links, in `apps/web/src/islands/NowDeskIsland.module.css`, `NowDeskIsland.tsx` and `apps/web/src/pages/index.astro`. You replace them with `ct-more` if they are still there (plan, Task 3, step 5); WP34 writes `ct-more` on its links from the start. Whoever merges second rebases.
- **With WP34, WP35, WP36:** `style-rules.test.ts` skips their files (`NOT_YET`) until they merge. If one has merged when you rebase, take its files off the list and make the test pass.

## Done when

- [ ] `pnpm verify` green; `pnpm ds:build` green.
- [ ] `packages/ui/test/tokens.test.ts` pins the new type, radius and shadow values; `style-rules.test.ts` finds no `--ct-link` as a text colour, no capitals outside the badge and the PlatformPlan, and no `.more`, outside `NOT_YET`.
- [ ] `pnpm qa:browser` green on every route at both sizes in both themes: axe (contrast, and links told apart in text), Archivo, no script error.
- [ ] `e2e/alerts-honesty.spec.ts` and `e2e/station-picker.spec.ts`'s layout-shift tests are green: no reserved height changed.
- [ ] The Alerts count shows on the desktop tab with no icon beside it, and still updates from the live service.
- [ ] In the dark theme every card has an edge you can see, and nothing that floats lies flat on what it covers (the handoff's pictures show it).
- [ ] No word on any page changed: `git diff main -- apps/web/src` has no change outside CSS, class names and the TabBar's markup.
- [ ] `docs/kit.md`, `BRAND.md` and the READMEs say the new values (a component's README is its spec); `docs/handoff/kit-refinements.md` has before and after for Now, a station, Plan and the map's pane in both themes.

PR titled "Kit: five refinements, across the kit and the app". Don't republish the Design System.

## Plan

One commit per task, in order; a step is one action with a result you can check. Paths are given by name, not line: three other threads are editing beside you.

**Goal:** Five of the six refinements on board 5 (headings, links, the active tab, shadow and corner, labels) are true everywhere in the kit and the app outside Now's own files.

**Architecture:** Most of it is token values in `packages/ui/src/tokens/tokens.json`, which reach every `ct-text-*` class and every `var(--ct-…)` user at once. What tokens can't reach is swept by hand: a few rules in `base.css` and `TabBar`, and the literals listed in each task. One new test scans the CSS so the old literals can't come back.

**Tech Stack:** TypeScript, CSS modules, Vitest (jsdom in `packages/ui`), Playwright through `pnpm qa:browser`.

**Design:** [`docs/roadmap/now-systems.md`](now-systems.md) › The six kit refinements, Reach. Board 5 (`docs/design/now-systems/5-Taste.png`) is the look.

## Global Constraints

- Values are *start* values from the design: headings 650; `display` and `title` -0.02em; `label` 13px on a 16px line, weight 500, no tracking, no `text-transform`; `radius-control` 10px, `radius-card` 14px, `radius-hero` 18px.
- `signal` keeps exactly three jobs: Express, the primary action, the now line. `link` is the focus ring's colour and nothing's text colour.
- Text is 4.5:1 on its ground in both themes; colour never carries a state alone.
- Never edit `tokens.css` by hand: `pnpm tokens` writes it.
- Any edit to `tokens.json` fails `pnpm check` until `pnpm --filter @caltrip/web icons` is run and `apps/web/scripts/icons.lock.json`, with any file it changed under `apps/web/public/`, is committed. It needs Playwright's Chromium.
- Not yours, in any task: `packages/ui/src/components/SavedTrip/`, `packages/ui/src/components/LineStrip/`, `packages/ui/src/components/SystemPicker/`, `apps/web/src/islands/SavedTripIsland.*`, `apps/web/src/islands/NowDeskIsland.*`, `apps/web/src/pages/systems/`, and `apps/web/src/pages/index.astro` apart from the lines Task 3 names. WP34 and WP35 apply the refinements there.
- No words on any page change. Don't republish the Design System.

## Review Focus

- **Dark theme, the 1px ring.** `shadow-card`'s ring reads `var(--ct-border)`; on `#171a20` cards over `#0e1014` it must still show as an edge. Task 2's check looks at it.
- **A component that floats but used `shadow-card`.** With the blur gone an InfoTip or the map's train card has no lift over what it covers. Task 2 moves each to `shadow-sheet`.
- **The Alerts count on desktop.** It is drawn inside the tab's icon; hiding icons must not hide it. Task 4's test pins it.
- **A link inside ink prose.** Ink on ink leaves the underline as the only cue; a link whose underline a local rule removed becomes invisible. Task 3, step 4 names the one such rule on `main`, and axe's link-in-text-block rule in `pnpm qa:browser` is the check for the rest.
- **Reserved heights.** `label` keeps its 16px line so nothing reserved changes; the layout-shift tests in `e2e/alerts-honesty.spec.ts` and `e2e/station-picker.spec.ts` are the proof and run in Task 6.

---

### Task 1: Type tokens (headings and labels)

**Files:**
- Modify: `packages/ui/src/tokens/tokens.json` (the `display`, `title`, `heading` and `label` styles; the usage notes of `signal-ink` and `link`), `packages/ui/src/tokens/tokens.css` (generated), `apps/web/scripts/icons.lock.json`
- Test: `packages/ui/test/tokens.test.ts`

- [ ] **Step 1: Write the failing test** in `packages/ui/test/tokens.test.ts`:

```ts
const tokens = JSON.parse(readFileSync(resolve(tokensDir, "tokens.json"), "utf8"));
const style = (n: string) => tokens.type.groups.flatMap((g: { styles: { name: string }[] }) => g.styles).find((s: { name: string }) => s.name === n)!;
it("headings are 650, and display and title are set tight", () => {
  for (const n of ["display", "title", "heading"]) expect(style(n).fontWeight).toBe(650);
  for (const n of ["display", "title"]) expect(style(n).letterSpacing).toBe("-0.02em");
});
it("a label is sentence case, and a badge keeps its capitals", () => {
  expect(style("label")).toEqual({ name: "label", fontSize: "13px", lineHeight: "16px", fontWeight: 500 });
  expect(style("badge").textTransform).toBe("uppercase");
});
```

- [ ] **Step 2:** Run `pnpm --filter @caltrip/ui test tokens`. Expected: both fail on today's 800 and the label's `textTransform`.
- [ ] **Step 3:** Edit the four styles in `tokens.json` to those values (delete the label's `letterSpacing` and `textTransform` keys: the generator leaves out what is absent). Reword the usage notes: `signal-ink` is "Red as text: 'your stop'." and `link` is "The focus ring."
- [ ] **Step 4:** Run `pnpm tokens`, then `pnpm --filter @caltrip/web icons`. Run the test again: PASS.
- [ ] **Step 5:** Commit `kit: headings at 650, labels in sentence case` (tokens.json, tokens.css, the icons lock and what it changed).

### Task 2: Shadow and corner

**Files:**
- Modify: `packages/ui/src/tokens/tokens.json` (`radius-control`, `radius-card`, `radius-hero`, `shadow-card`); `.card` in `apps/web/src/styles/app.css`; the floating users below
- Test: `packages/ui/test/tokens.test.ts`

- [ ] **Step 1: Write the failing test:**

```ts
const tok = (group: "radius" | "shadow", n: string) => tokens[group].tokens.find((t: { name: string }) => t.name === n)!.value;
it("corners step down, and a resting card is an edge with a 1px shadow", () => {
  expect([tok("radius", "radius-control"), tok("radius", "radius-card"), tok("radius", "radius-hero")]).toEqual(["10px", "14px", "18px"]);
  expect(tok("shadow", "shadow-card")).toBe("0 0 0 1px var(--ct-border), 0 1px 2px rgba(21,23,28,.05)");
});
```

- [ ] **Step 2:** Run it: FAIL.
- [ ] **Step 3:** Set those values; reword `shadow-card`'s usage to "Resting card: a 1px edge and a 1px shadow." Run `pnpm tokens` and the icons step.
- [ ] **Step 4:** Give the app's flat card the same treatment: `.card` in `apps/web/src/styles/app.css` gains `box-shadow: var(--ct-shadow-card)`. Do the same for the card-like surfaces that don't use `.card`: every rule in `PlanIsland`, `StationBoardIsland`, `StationSearchIsland` and `AlertsIsland`'s CSS that sets `surface` with `radius-card` on the canvas.
- [ ] **Step 5:** `shadow-card` has nine users on `main`. SavedTrip's `.root` is WP34's. Move what floats over other content to `shadow-sheet`: InfoTip's `.panel` (drop its inset hairline), Dialog's `.inline`, SourcesCard's `.root`, `.floatGlance` in `apps/web/src/baymap/BayMap.module.css`, `.card` in `apps/web/src/baymap/TrainCard.module.css` (drop its own `0 0 0 1px` ring), `.skip` in `app.css`. AlertCard's `.yours` and PlatformPlan's `.banner` rest on a surface and keep `shadow-card`.
- [ ] **Step 6:** Check the derived radii still read right: SegmentedControl's `calc(var(--ct-radius-control) - 3px)` is now 7px, and `BayMap.module.css`'s `calc(var(--ct-radius-control) + 6px)` is now 16px. Leave the `calc()`s; change one only if its picture is wrong.
- [ ] **Step 7:** `pnpm build:e2e && pnpm qa:browser --routes /stations/palo-alto/,/plan/,/alerts/,/map/ --out apps/web/qa-output/wp33`. Look at each picture in both themes: every card has a visible edge in dark, nothing floating lies flat on what it covers. Expected: the run is green (axe, fonts, hydration).
- [ ] **Step 8:** Commit `kit: a card is an edge and a 1px shadow; corners at 10, 14 and 18`.

### Task 3: Links

**Files:**
- Modify: `packages/ui/src/base.css`; the text-colour users below; the shared `.more` lines
- Create: `packages/ui/test/style-rules.test.ts`

**Interfaces:**
- Produces: the global class `ct-more` (in `base.css`), which WP34 and WP35 put on their standalone action links.

- [ ] **Step 1: Write the failing test** `packages/ui/test/style-rules.test.ts`. It reads every `.css` file and every `<style>` block of every `.astro` file under `packages/ui/src` and `apps/web/src`, as `packages/ui/test/keyframes.test.ts` reads CSS, and asserts:

```ts
// Files other packages own until they merge; whoever merges last empties this list.
const NOT_YET = ["components/SavedTrip/", "components/LineStrip/", "islands/SavedTripIsland", "islands/NowDeskIsland", "pages/index.astro"];
it("link blue is never a text colour", () => {
  // every declaration `color: var(--ct-link)` → none, outside NOT_YET
});
it("only the badge and the platform plan are set in capitals", () => {
  // every `text-transform: uppercase` → only in tokens.css (.ct-text-badge) and components/PlatformPlan/
});
it("an action link is the kit's, not a page's", () => {
  // no selector named `.more` outside NOT_YET
});
```

- [ ] **Step 2:** Run `pnpm --filter @caltrip/ui test style-rules`: the first and third fail (the second fails until Task 5; mark it `it.fails` for now and say so in the commit).
- [ ] **Step 3:** In `base.css`: `a` becomes `color: var(--ct-ink)` with a 1px underline at a 2px offset. Add `.ct-more`: an inline-flex link at least `--ct-target` tall, `ink`, weight 600, its underline 1px in `border` at a 4px offset and in `ink` on hover, followed by an arrow drawn by `::after` with empty alternative text (`content: "→" / ""`) and a 6px gap.
- [ ] **Step 4:** Take `--ct-link` off as a text colour, giving each `ink` and an underline. On `main` they are: SystemCard's `.actionButton`, StationPickerOpen's `.locate` and `.emptyLink`, ConnectionCard's `.link` (it takes `ct-more`'s look: weight 600, the arrow), RemindButton's `.link`, `.along a` and `.chQuiet a` in `baymap/pane/area.module.css`, `.near a:hover` and `.plan a` in `StationSearchIsland.module.css`, `.skip` in `app.css`. `.along a` is a link in a sentence that sets `text-decoration: none`: it gets its underline back, or ink on ink hides it. `.list a` and `.near a` in `StationSearchIsland.module.css` are whole rows, not words in a sentence, and stay without one. Every `:focus-visible` ring stays `link`.
- [ ] **Step 5:** The shared lines. If `.more` still exists in `apps/web/src/islands/NowDeskIsland.module.css` and in `apps/web/src/pages/index.astro`'s style block, delete both rules and change the class to `ct-more` on their four links ("All departures at …" and "Open the live map", in the island and in the page's scenario markup); the third check then needs neither file in `NOT_YET`. If WP34 has merged, its links already say `ct-more` and there is nothing to do.
- [ ] **Step 6:** Run the test: the first and third PASS. `pnpm qa:browser --routes /,/stations/,/stations/palo-alto/` green (axe's link-in-text-block rule must pass: the underline is the cue).
- [ ] **Step 7:** Commit `kit: links are ink; ct-more for a link that stands alone`.

### Task 4: The active tab

**Files:**
- Modify: `packages/ui/src/components/TabBar/TabBar.tsx` (the icon span and the badge in it), `TabBar.module.css`, `README.md`, `preview.html`; check `apps/web/src/components/SiteHeader.astro` and `AlertsCount.astro` (they copy the badge from a `<template>`)
- Create: `packages/ui/test/tabbar.test.tsx`

- [ ] **Step 1: Write the failing test:**

```tsx
// The kit's tests have no testing library: render to a string and parse it, as linestrip.test.tsx does with renderToString.
const html = (el: ReactElement) => { const d = document.createElement("div"); d.innerHTML = renderToString(el); return d; };
it("the alerts count is not inside the icon, so it stays when icons go", () => {
  const badge = html(<TabBar active="now" alertsCount={3} orientation="top" />).querySelector("[data-alerts-count]")!;
  expect(badge.textContent).toBe("3");
  expect(badge.closest("[data-tab-icon]")).toBeNull();
});
it("the active tab says so without colour", () => {
  const current = html(<TabBar active="plan" />).querySelectorAll('[aria-current="page"]');
  expect(current).toHaveLength(1);
  expect(current[0].textContent).toContain("Plan");
});
```

- [ ] **Step 2:** Run it: the first fails (no such attributes; the badge is inside `.icon`).
- [ ] **Step 3:** In `TabBar.tsx` mark the icon span `data-tab-icon` and move the badge out of it to be the tab's own child, marked `data-alerts-count`. Keep its accessible wording as it is.
- [ ] **Step 4:** In `TabBar.module.css`: the active tab is `ink`, its label 650, with no tinted ground (delete the two `color-mix` rules, `.top`'s and `.responsive`'s). From 960px in `top` and `responsive`: icons are not drawn, the active tab carries a 2px `ink` rule under its label, and the badge sits after the label. In `bottom`: icons stay, and the active tab carries the same 2px rule at the bar's top edge. Update the badge's offsets (`.top .badge`, `.responsive .badge`) for its new parent.
- [ ] **Step 5:** Make the live count still land: read `SiteHeader.astro` and `AlertsCount.astro`, and change the `<template>` or the copy's target only if the moved badge needs it. `pnpm build:e2e && pnpm e2e focus-tabbar` green; `pnpm e2e alerts` green.
- [ ] **Step 6:** Update the README's first paragraph and the preview. Commit `kit: the active tab is ink with a rule; desktop tabs are words`.

### Task 5: Hand-written capitals and heading weights

**Files:**
- Modify: the rules listed here, and nothing in the files under Global Constraints

- [ ] **Step 1:** Remove the `it.fails` from Task 3's second check and run it: FAIL, naming the files.
- [ ] **Step 2:** Capitals to the label style (delete `text-transform` and tracking, set 13px/16px weight 500, or use the `ct-text-label` class where the markup is the component's own): AlertCard's `.meta`, DayPart's `.eyebrow`, Timetable's `.caption` and `.root thead th` (the header row keeps its height), `.key > .groupH` in `baymap/pane/OnTheMap.module.css`. PlatformPlan's two rules stay. SavedTrip's `.alsoTitle` is WP34's.
- [ ] **Step 3:** Hand-written 800 on a title becomes 650 (46 rules set 800 on `main`; these are the titles). Kit: `.title` in AlertCard, Dialog, EmptyState, InfoTip, Sheet and SourcesCard; ConnectionCard's `.name`; PlatformPlan's `.bannerHead`; StatusStrip's `.headline`; OfflineBanner's `.lead`. App: `.title` in `baymap/TrainCard`, `.head` in `baymap/lines/Strip`, `.groupH` in `baymap/pane/OnTheMap`, `.groupHead` in `baymap/pane/pane`, `.big` in `RideIsland`, `.placeName` in `StationSearchIsland`, `.fact-title` and `.conn-name` in `pages/stations/[id].astro`. Every other 800 (Button, DelayTag, ServiceBadge, TrainChip, the tab's badge, a stressed stop or line name) is emphasis, not a heading, and stays. SavedTrip's `.title` is WP34's.
- [ ] **Step 4:** Run the test: PASS. `pnpm --filter @caltrip/web check` green (`motion-css.mjs` holds the station page's CSS under 4 KB).
- [ ] **Step 5:** Commit `kit and app: no capitals or 800 written by hand on a label or a title`.

### Task 6: Docs, pictures, the whole check

**Files:**
- Modify: `docs/kit.md` wherever it states one of these values, `packages/ui/BRAND.md` (Colour, Type, Space and shape), the READMEs of TabBar, AlertCard, InfoTip, SourcesCard and PlatformPlan; `docs/roadmap.md` (take WP33's row out of Open packages)
- Create: `docs/handoff/kit-refinements.md` from `docs/handoff/TEMPLATE.md`, pictures in `docs/handoff/kit-refinements/`

- [ ] **Step 1:** Edit each to the new values; `BRAND.md` › Colour drops the active tab from red's jobs.
- [ ] **Step 2:** `pnpm ds:build` green. `pnpm verify` green. `pnpm qa:browser --out docs/handoff/kit-refinements` and put four pairs (before from `main`, after from the branch) in the handoff: Now, a station, Plan, the map's pane, in both themes.
- [ ] **Step 3:** Commit `docs: the kit's new values`. Open the PR "Kit: five refinements, across the kit and the app".
