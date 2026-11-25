#!/bin/sh
# Fetches what the throwaway map prototype needs and does not commit: MapLibre GL JS 6.15 (ESM build and its
# worker), PMTiles 4.5, and the production corridor tiles (z7-14). Run from this folder, then serve the repo root.
set -e
cd "$(dirname "$0")"
mkdir -p vendor data
for f in maplibre-gl.mjs maplibre-gl-worker.mjs maplibre-gl-shared.mjs maplibre-gl.css; do
  curl -fsSL -o "vendor/$f" "https://unpkg.com/maplibre-gl@6.15.0/dist/$f"
done
curl -fsSL -o vendor/pmtiles.js "https://unpkg.com/pmtiles@4.5.0/dist/pmtiles.js"
curl -fsSL -o data/corridor.pmtiles "https://tiles.atropalatex.shop/caltrain-corridor.pmtiles"
ls -la vendor data
