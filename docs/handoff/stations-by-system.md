# Handoff — `stations-by-system` thread

Asked for by the owner on 2027-01-02, after #297.

## Shipped
- **A system is one section** with its mark on its head (`apps/web/src/stations/List.tsx`, `model.ts` › `sectionsOf`). Rows no longer repeat it.
- **Each line is one unbroken list** under its system, side by side from about 600px, one below the other on a phone (`List.module.css`).
- **"On no line in this week's data" is gone.** Its 12 stops end Muni's section as "Other stops", with why.

| Desktop | Phone |
| --- | --- |
| ![](stations-by-system/list-1440-light.png) | ![](stations-by-system/bart-390-light.png) |
| ![](stations-by-system/list-1440-dark.png) | ![](stations-by-system/bart-390-dark.png) |
| ![](stations-by-system/ferries-1440-light.png) | ![](stations-by-system/ferries-390-light.png) |
| ![](stations-by-system/other-1440-light.png) | ![](stations-by-system/other-390-light.png) |
| ![](stations-by-system/search-1440-light.png) | ![](stations-by-system/search-390-light.png) |

## Why those 12 stops
The network file keeps one trip's stops for each line, one way. Read from 511's regional feed of 2027-01-02 (`stop_times.txt`, by direction): 11 are called at only by return trips (J, L, M and N; San Jose & Geneva by J, K and M), and Ulloa & Lenox only by short runs of the L and M.

## Stubbed or deferred
- Those stops on their own lines: the network file would have to say which lines call at each (`tools/map/lib/network.mjs`). Nearness can't stand in for it: it finds no line for two of the 12 and three for Ulloa & Lenox.
