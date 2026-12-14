#!/bin/sh
# The spike's pipeline, as it was run on 2026-12-13. Not part of any build: a record of how draft/ and shots/ were made.
#
#   LOOM=/path/to/loom/build ./run.sh <name> [octi options...]
#
# Reads out/<name>.json (from convert.py) and writes out/<name>.topo.json, .loom.json, .octi.json (the layout),
# out/<name>.svg (the octilinear diagram) and out/<name>.geo.svg (the same network before octi, for comparison).
# LOOM's renderer measures in units of about 10 m, so a line a rider can see needs the widths below.
set -e
n=$1; shift
B=${LOOM:?set LOOM to the directory holding the topo, loom, octi and transitmap binaries}
RENDER="--line-width 260 --line-spacing 90 --outline-width 20 --station-label-textsize 520 --line-label-textsize 380 --no-deg2-labels"
"$B/topo" < "out/$n.json" > "out/$n.topo.json"
"$B/loom" < "out/$n.topo.json" > "out/$n.loom.json"
"$B/octi" "$@" < "out/$n.loom.json" > "out/$n.octi.json"
"$B/transitmap" -l $RENDER < "out/$n.octi.json" > "out/$n.svg"
"$B/transitmap" -l $RENDER < "out/$n.loom.json" > "out/$n.geo.svg"
ls -la "out/$n.octi.json" "out/$n.svg"
