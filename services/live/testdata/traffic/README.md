# Traffic test data

Nothing here came from TomTom.

- `tile.pbf`: four horizontal lines in one layer named `Traffic flow`, written by hand in `internal/traffic/tiles_test.go` (`testTile`). Regenerate it with `go test ./internal/traffic -run Committed -update`.
- `illustrative.json`: the sample the service serves in replay mode (a devbox with no key), `"source":"replay"`, `"attribution":"Illustrative"`. It has six stretches of US-101 (San Mateo to Redwood City, Palo Alto), I-280 (near Page Mill) and I-880 (Oakland to San Leandro, Hayward, and a short closure near Fremont). They were traced from the OpenStreetMap highways in `apps/web/public/map/dev.pmtiles` (© OpenStreetMap contributors, ODbL) by snapping a point every 250 m to the nearest highway. The slowness steps were chosen by hand and describe no real day.
