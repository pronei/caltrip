# WP5 Budgets, real performance, facts

Labels: `pass-3`, `perf`, `infra`, `documentation`. Branch: `thread/budgets` from `main`. Agent: any.

You are one thread doing what `docs/threads.md` planned as tasks 4.1 (what WP1 left), 4.2 and 4.5. Read `CLAUDE.md` (or `AGENTS.md`), `docs/roadmap.md` › Sizing rules, `docs/adr/0002-island-runtime.md` and `docs/handoff/{screens-whole,live-in-app}.md`. The acceptance lists for 4.1, 4.2 and 4.5 in `docs/threads.md` apply.

**Depends on:** WP4 merged; #61 merged with previews working (D4). The RUM token is optional: the snippet is skipped when it is unset.

## You own

- `apps/web/**` and `apps/web/astro.config.mjs`
- `.github/workflows/lighthouse.yml`, `lighthouserc.*`
- `docs/facts.md`, the copy strings it corrects in `apps/web` and `packages/data/src/fixtures`

## Milestones (one commit each, one PR at the end)

1. **Script budget.** Every island page, and `/map`'s initial script before the lazy MapLibre chunk, at or under 70 KB gzip, measured after WP4's live client. Update the ADR with the final numbers.
2. **Lighthouse CI** against each PR's preview URL, mid-range Android on 4G: fails on LCP over 2.0 s, CLS over 0.05 or the script budget.
3. **RUM.** LCP, INP and CLS at p75 from production, no cookies, no personal data, skipped without a token.
4. **Facts.** `docs/facts.md` lists each claim with a primary source and date, or marks it unsourced: Express SF–SJ in 59 min (the GTFS says 60), the heritage line, the Kerouac material, the Jan 1, 2027 fare change, the Dec 5 Holiday Train. Unsourced claims are removed from the app or labelled illustrative.

## Done when

- [ ] Per-page script table (gzip and brotli) in the PR, every row at or under 70 KB gzip.
- [ ] A Lighthouse run on this PR's own preview, numbers against the Budgets board.
- [ ] No behaviour or accessibility regression: axe clean in both themes, screenshots unchanged from WP4's.
- [ ] No timetable value invented.
- [ ] `pnpm build && pnpm check` green; `actionlint` passes.
- [ ] `docs/handoff/budgets.md` from the template.

PR titled "perf: script budget, Lighthouse CI, RUM, facts", closing this issue.
