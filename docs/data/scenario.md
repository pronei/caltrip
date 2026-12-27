# The fixture scenario

`packages/data/src/fixtures/scenario-2026-10-22.ts`, shown only with `PUBLIC_SCENARIO=1`: Thursday, October 22, 2026, 5:57 PM, saved trip San Francisco → Palo Alto.

- **Real:** train times, stops and fares are the published weekday schedule; `test/scenario.test.ts` checks each against `generated/caltrain.json`. When a refresh breaks that test, fix the fixture in its own PR.
- **Illustrative, and labelled:** tracks, delays, statuses, vehicle positions, connecting-agency times, alerts, the fare change, Diridon's facilities, the live layer's 8 s age. A value keeps the label even when the fact behind it is true.

The values screens and tests lean on:

| where | values |
| --- | --- |
| The hero | 526 Express 6:20 → 6:59, Trk 6, on time, $8.50 |
| After it | 154 Local 6:25 → 7:14 (+4, Trk 4), 428 Limited 6:48 → 7:29, 156 Local 6:55 → 7:44 |
| Diridon northbound | 153 Local 5:58 boarding, Trk 4 (moved from 2); 527 Express 6:22, Trk 3; 155 Local 6:28, track not yet assigned |
| Alerts | minor delay on 154 (touches the trip); construction at Diridon (elsewhere); fare change Jan 1, 2027; Holiday Train Dec 5, 2026 |

Everything else is in the fixture file. Which claims may be used as copy: [`../facts.md`](../facts.md).
