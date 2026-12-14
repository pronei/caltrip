# Lines view: the layout spike

Not the canvas (that is exported into the folder above this one; its brief is [`docs/design/lines-view-brief.md`](../../lines-view-brief.md)). On 2026-12-13 the owner asked whether the Bay's six systems could be drawn as a metro diagram, and whether a tool could draw the layout. This folder and its neighbours `../draft/` and `../shots/` are the answer to the second half: [LOOM](https://github.com/ad-freiburg/loom) (University of Freiburg, GPL-3.0) run once on the committed network file, with what it gave and what it didn't. The design it serves is [`docs/superpowers/specs/2026-12-13-map-lines-view-notes.md`](../../../superpowers/specs/2026-12-13-map-lines-view-notes.md); the package that turns a draft into the layout is [WP30](../../../roadmap/wp30-lines-diagram.md).

**Nothing here ships and nothing here is the layout.** The drafts are where the layout's hand-tuning starts.

## Pictures

Drawn by LOOM's own renderer, which cuts names short and lets them collide; the app draws its own.

| Picture | What it shows |
| --- | --- |
| [`shots/1-four-systems-ranked-stops.png`](../shots/1-four-systems-ranked-stops.png) | Caltrain, BART, VTA and Muni with stops of rank 0 and 1 only (125 stations): the clearest read of the shape |
| [`shots/2-four-systems-every-stop.png`](../shots/2-four-systems-every-stop.png) | The same four with every stop (239 stations) |
| [`shots/3-six-systems-every-stop.png`](../shots/3-six-systems-every-stop.png) | All six (269 stations): what ferries and regional rail do to it |
| [`shots/4-loom-alone-geographic-scale.png`](../shots/4-loom-alone-geographic-scale.png) | LOOM with no help: angles straightened, distances kept, so San Francisco is a knot and the Peninsula is empty |

## Drafts

`../draft/four-systems.json` and `../draft/six-systems.json` are LOOM's `octi` output for pictures 2 and 3, with its debugging fields removed and coordinates rounded.

- A GeoJSON `FeatureCollection`. A `Point` is a node; one with `station_id` is a station, and that id is the network file's (`bart:901109`, `millbrae`). A `LineString` is a run of track between two nodes (`from`, `to`), and its `lines` are the lines on it, each `{ id, label, color }` with the network file's line id, **in the order LOOM put them across the run**.
- **The coordinates are not places.** They look like longitude and latitude because LOOM reads and writes them, but the network was turned 40° clockwise and spread out before LOOM saw it (below), and `octi` then moved every station onto a grid. Read them as a drawing's x and y.
- Every station the converter gave LOOM is in the draft: 239 and 269.
- **What isn't in them.** Stations of different systems within 250 m of each other were given to LOOM as one node, under the id of the Caltrain or BART station, so that a connecting station comes out as one mark: 13 in the four-system draft, 17 in the six. And a station no line's stop list names (the 12 Muni stops only the other direction's trips call at, `docs/map.md` › Systems) is on no run. The layout places all 297.

## What LOOM gave

- A layout in 3 to 7 seconds from `packages/data/generated/network.json`, with no GTFS feed and no key.
- Shared track found and drawn side by side, in an order that rarely crosses: BART's lines and Muni's five in one Market Street bundle.
- Connecting stations as one mark: Embarcadero, Balboa Park, Millbrae, San Jose Diridon, Milpitas.
- Every stop of every system fits.

## What it didn't

- **A metro diagram on its own** (picture 4). LOOM keeps geographic scale. Pictures 1 to 3 needed a step that is not LOOM's, in `convert.py`: turn the Bay 40° clockwise, then spread the stations evenly along each axis, keeping their order (`--rotate 40 --equalize 0.85`).
- **A straight Caltrain.** It turns four times between San Francisco and Gilroy. `octi` has no option to pin a station or hold a line straight.
- **Ferries.** Schematised like rail, they tangle at the Ferry Building and cross the Peninsula (picture 3).
- **Clean regional rail.** Capitol Corridor comes out with a loop near Fremont. Not traced: it may be the converter's cut of the line's shape or LOOM's merging of overlapping track.
- **Small faults:** the Market Street bundle twists once near Van Ness, and the Millbrae and SFO corner is muddled.
- **Names.** `octi`'s output has no place for a name; LOOM's renderer places them and does it poorly.

## How it was made

LOOM at commit `1e47578` (2026-07-24), built natively with CMake; none of its optional ILP solvers. Build it outside Docker, or give the container memory: its build at `-j8` ran a 2 GiB VM out of memory.

From a scratch folder with an `out/` in it, `<repo>` being this repository:

```
python3 <repo>/docs/design/lines-view/spike/convert.py <repo>/packages/data/generated/network.json out/four.json --systems caltrain,bart,vta,muni --merge-m 250 --rotate 40 --equalize 0.85
LOOM=<loom>/build <repo>/docs/design/lines-view/spike/run.sh four
```

`--max-rank 1` gives picture 1; leaving out `--systems` gives picture 3; leaving out `--rotate` and `--equalize` gives picture 4. `convert.py` reads only the network file; `run.sh` is the four LOOM tools in a row. `list-stops.py` writes [`../lines-and-stops.md`](../lines-and-stops.md), the reading copy of the network file the design brief attaches.

LOOM is not a dependency of this repo and is not meant to become one. The drafts are its output, kept as data.
