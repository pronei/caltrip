# Caltrip

An unofficial, HTML-first rethink of caltrain.com, built with a design system that lives in code. Not affiliated with Caltrain or the Peninsula Corridor Joint Powers Board; no Caltrain or partner-agency marks are used.

## Map

| path | what |
| --- | --- |
| `apps/web` | the web app: Astro 7, React 19 islands, static output, offline timetable later |
| `packages/ui` | the design system: `tokens.json` → `tokens.css`, base styles, React components with guidelines and previews |
| `tools/design-system` | builds the Design System artifact files from `packages/ui` (`pnpm ds:build`) |
| `services/live` | reserved: the Go GTFS-Realtime ingest and SSE API |

## Run

Node 26, pnpm 10 (`corepack enable` installs the pinned one).

```sh
pnpm install
pnpm dev          # http://localhost:4321
pnpm build        # tokens → app → design-system files
pnpm check
```

Secrets live in `apps/web/.env` (see `.env.example`); on boxes.dev they come from Project settings → Environment files. Without a 511 key the app runs on fixtures.

## Design system

`packages/ui/src/tokens/tokens.json` is the single source of truth for colour, type, spacing, radius and shadow; `pnpm tokens` regenerates `tokens.css`. Components are React 18/19-compatible so the Design canvas (React 18) and the app (React 19) run the same code. `pnpm ds:build` produces `tools/design-system/dist/ds/project`, which `/design-sync` in Claude Code publishes to the Design System artifact as a read-only, code-synced system.

## Data honesty

Times come from the published GTFS schedule or the 511 real-time feed and say which. Illustrative values are labelled. Connecting agencies get dashed logo wells until they supply their marks.
