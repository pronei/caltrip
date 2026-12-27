# Design canvases

The screens are designed on Claude Design canvases, which are Design artifacts on claude.ai. A devbox can't open one in a browser: Cloudflare's bot check answers its data-centre IP, and nothing on the box is signed in to claude.ai. So each canvas a work package needs is exported here, one folder per canvas.

| Folder | Canvas | What's on it |
| --- | --- | --- |
| [`caltrain-com-revamp/`](caltrain-com-revamp/README.md) | [Caltrain.com Revamp](https://claude.ai/artifact/AiS1Ci6jBqSaaQJFq7FR6X) | The October concept: phone screens and the desktop home, the live map's three levels, architecture, budgets, motion, the components quick look, the type options |
| [`station-picker/`](station-picker/README.md) | [StationPicker](https://claude.ai/artifact/QJu2j8LeK11HL5UP7nDyqX) | The proposed StationPicker: its parts and states, Plan with it closed and open at 390 and 1440 in both themes, the places it lives, its spec |
| [`map-pane/`](map-pane/README.md) | [Map pane](https://claude.ai/artifact/Ahi3UngVgHKz2qP4Yq5krJ) | The live map's side pane and bottom sheet at desktop 1440 and phone 390 (peek, half, full) in both themes, every state of each part, and the spec and decisions for #190; and the second pass for #204: the pane put away, system cards that open to their keys, a card for any train with how it has run, a picked train's badge of its kind, the three shortcuts, and their spec; and the third pass for `map-systems-brief.md`: every set of systems in "On the map", the Systems button's count, line colours and shared track, and its spec (boards 79 to 82); and the fourth pass (boards 83 to 99) for #236, #232, #247 and #235: the chip, a system’s card with its lists, the station’s card in the phone’s sheet, the sheet’s drag |
| [`station-card/`](station-card/README.md) | [Map: other systems' station card](https://claude.ai/artifact/7a5GZpABhrGri3oyrRbtgg) | A card for a picked BART, VTA, Muni, ferry or regional-rail station on the live map: every state of the card in both themes, MacArthur picked at 1440 and Rockridge at 390, how a station gets picked (tap, snap, double tap, by zoom), the spec and decisions for WP25, and the three looks considered |
| `map-rework/` | none: a prototype (#173) | `mock/` and the pictures of it in `shots/` |
| [`lines-view/`](lines-view/README.md) | [Map: Lines](https://claude.ai/artifact/FxM9KNXKyfnaGow3t74pBW) | The Lines view, for WP30 to WP32, from [`lines-view-brief.md`](lines-view-brief.md): the view at desktop 1440 and phone 390 in both themes at its three sizes, with a train and a station picked; the diagram's parts; the skeleton, with every placed station's grid cell in its markup; the strip, one line stop by stop, and its states; a switch for every line in a system's card and the Bay pane's new order; the spec and decisions. Beside the export: [`lines-and-stops.md`](lines-view/lines-and-stops.md), every line's stops in order with where a rider can change, and [a layout tool's drafts](lines-view/spike/README.md) of the Bay as a metro diagram (`draft/`, `shots/`, `spike/`), with what is wrong with them |
| [`live-mark/`](live-mark/README.md) | [Live mark and sources card](https://claude.ai/artifact/3viS7LtAQWaUKfWr7Njupd) | Caltrip's own live mark and the card that says where the data comes from, from [`live-dot-brief.md`](live-dot-brief.md): the mark's six states, its pulse and its reduced-motion twin, on the pixel grid at 8, 10, 12 and 16 px; the label that opens the card, in every state; the card's rows for each screen, late, silent, offline and illustrative, down to 320 px; Now, a station, Plan, a ride, Alerts and the live map at 390 and 1440 in both themes; the spec and decisions |

A canvas folder holds a picture of every board (`NN-<Board>.png`, at the board's own size), a `README.md` with each board's title, page and size and the canvas's own notes (they say what on it is illustrative), and `source/` with each board's markup (`*.dc.html`), the canvas index and its stylesheets. Read the markup for exact copy, data and the states a picture doesn't show: an interactive board's picture is its first state.

Canvases change on claude.ai, not here. Each README says when it was exported; if the issue points at something newer, export it again.

## Exporting a canvas

This needs a Claude Code session with the Artifact tool, which only sessions in the Claude desktop app have. A terminal `claude` and a devbox thread don't, whatever they sign in with: on Claude Code 2.1.330 with the owner's claude.ai login, neither had it.

1. `Artifact` `list` with `scope: "files"` on the canvas's link.
2. `Artifact` `read` with `paths`: `project/canvas.json`, every other file under `project/`, and `artifact-type/dc-runtime.js`. Then read each upload the boards name as `/_blob/<id>`, one call each with the id as `path`. Everything lands in one folder, which the read names.
3. `pnpm design:shots <that folder> --out docs/design/<canvas> --from <the canvas's link>`. It serves the folder the way the canvas does, renders each board with Playwright at its own size, and writes the pictures, `README.md` and `source/`. It exits 1 and names any file the folder is missing: read those and run it again.
4. Look at the pictures, then commit the folder.

Without `--out` it writes to `apps/web/qa-output/design/<canvas>/`, which git ignores, for a look without a commit. Boards that load fonts from Google Fonts need the network.
