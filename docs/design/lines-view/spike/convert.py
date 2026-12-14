#!/usr/bin/env python3
"""Spike: packages/data/generated/network.json -> a LOOM line graph (GeoJSON, WGS84).

One node per station, one edge per consecutive pair of stops on each line, carrying that line and the piece of the
line's shape between the two stops. Lines that share track give overlapping edges; LOOM's `topo` merges them.

usage: convert.py network.json out.json [--systems a,b] [--max-rank N] [--merge-m M] [--rotate DEG] [--equalize A]
  --max-rank N   keep only stations of rank <= N (a line's first and last stop are always kept)
  --merge-m M    stations of different systems within M metres become one node (a connecting station)
  --rotate DEG   turn the network clockwise by DEG about its middle before anything else (north no longer up)
  --equalize A   0..1: spread stations evenly along each axis (rank order kept), blended with geography by A
"""
import json
import math
import sys


def arg(name, default=None):
    if name in sys.argv:
        return sys.argv[sys.argv.index(name) + 1]
    return default


def metres(a, b):
    k = math.cos(math.radians((a[1] + b[1]) / 2))
    return math.hypot((a[0] - b[0]) * 111320 * k, (a[1] - b[1]) * 110540)


def cut(shape, cum, a, b):
    """The part of `shape` between distances a and b along it (cum: each point's distance)."""
    def at(d):
        for i in range(1, len(shape)):
            if cum[i] >= d:
                seg = cum[i] - cum[i - 1]
                t = 0 if seg == 0 else (d - cum[i - 1]) / seg
                p, q = shape[i - 1], shape[i]
                return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]
        return list(shape[-1])
    mid = [list(shape[i]) for i in range(len(shape)) if a < cum[i] < b]
    return [at(a)] + mid + [at(b)]


def short(name, system):
    for tail in (" BART", " Caltrain Station", " Caltrain", " Station"):
        if name.endswith(tail):
            name = name[: -len(tail)]
    return name


def main():
    src, out = sys.argv[1], sys.argv[2]
    systems = arg("--systems")
    systems = systems.split(",") if systems else None
    max_rank = int(arg("--max-rank", "9"))
    merge_m = float(arg("--merge-m", "0"))
    net = json.load(open(src))

    stations = {}
    for sysd in net["systems"]:
        if systems and sysd["id"] not in systems:
            continue
        for st in sysd["stations"]:
            stations[st["id"]] = dict(st, system=sysd["id"])

    # Connecting stations: stations of different systems close together share a node.
    node_of = {sid: sid for sid in stations}
    if merge_m > 0:
        ids = sorted(stations, key=lambda s: (stations[s]["system"] != "caltrain", stations[s]["system"] != "bart", s))
        for i, a in enumerate(ids):
            if node_of[a] != a:
                continue
            for b in ids[i + 1:]:
                if node_of[b] != b or stations[a]["system"] == stations[b]["system"]:
                    continue
                pa, pb = stations[a], stations[b]
                if metres((pa["lon"], pa["lat"]), (pb["lon"], pb["lat"])) <= merge_m:
                    node_of[b] = a

    feats, used, n_edges = [], set(), 0
    for sysd in net["systems"]:
        if systems and sysd["id"] not in systems:
            continue
        for line in sysd["lines"]:
            shape = line["shape"]
            raw = [0.0]
            for i in range(1, len(shape)):
                raw.append(raw[-1] + metres(shape[i - 1], shape[i]))
            scale = (line["lengthM"] / raw[-1]) if raw[-1] else 1
            cum = [d * scale for d in raw]
            stops = line["stops"]
            keep = [s for k, s in enumerate(stops) if k in (0, len(stops) - 1) or stations[s["station"]]["rank"] <= max_rank]
            label = line["name"].replace(" Line", "")
            lobj = {"id": line["id"], "label": label, "color": (line["color"] or "#888780").lstrip("#")}
            for a, b in zip(keep, keep[1:]):
                na, nb = node_of[a["station"]], node_of[b["station"]]
                if na == nb:
                    continue
                geom = cut(shape, cum, a["alongM"], b["alongM"])
                geom[0] = [stations[na]["lon"], stations[na]["lat"]]
                geom[-1] = [stations[nb]["lon"], stations[nb]["lat"]]
                used.update((na, nb))
                n_edges += 1
                feats.append({"type": "Feature", "geometry": {"type": "LineString", "coordinates": geom},
                              "properties": {"from": na, "to": nb, "lines": [lobj]}})
    # LOOM's topo treats two stations with one label as one station, so a name two systems share says its system.
    labels = {sid: short(stations[sid]["name"], stations[sid]["system"]) for sid in used}
    seen = {}
    for sid, label in labels.items():
        seen.setdefault(label.lower(), []).append(sid)
    for same in seen.values():
        if len(same) > 1:
            for sid in same:
                labels[sid] = f"{labels[sid]} ({stations[sid]['system']})"
    for sid in sorted(used):
        st = stations[sid]
        feats.append({"type": "Feature", "geometry": {"type": "Point", "coordinates": [st["lon"], st["lat"]]},
                      "properties": {"id": sid, "station_id": sid, "station_label": labels[sid]}})
    rot = math.radians(float(arg("--rotate", "0")))
    if rot:
        pts = [f["geometry"]["coordinates"] for f in feats if f["geometry"]["type"] == "Point"]
        cx = sum(p[0] for p in pts) / len(pts); cy = sum(p[1] for p in pts) / len(pts)
        k = math.cos(math.radians(cy))
        def turn(x, y):
            mx, my = (x - cx) * 111320 * k, (y - cy) * 110540
            rx = mx * math.cos(rot) + my * math.sin(rot); ry = -mx * math.sin(rot) + my * math.cos(rot)
            return [cx + rx / (111320 * k), cy + ry / 110540]
        for f in feats:
            g = f["geometry"]
            g["coordinates"] = turn(*g["coordinates"]) if g["type"] == "Point" else [turn(x, y) for x, y in g["coordinates"]]
        for st in stations.values():
            st["lon"], st["lat"] = turn(st["lon"], st["lat"])
    eq = float(arg("--equalize", "0"))
    if eq > 0:
        import bisect
        def remap(vals):
            v = sorted(set(vals)); lo, hi = v[0], v[-1]
            t = [lo + (hi - lo) * i / (len(v) - 1) for i in range(len(v))]
            def f(x):
                if x <= lo: return lo
                if x >= hi: return hi
                i = bisect.bisect_right(v, x) - 1
                r = (x - v[i]) / (v[i + 1] - v[i])
                return (1 - eq) * x + eq * (t[i] + (t[i + 1] - t[i]) * r)
            return f
        fx = remap([stations[s]["lon"] for s in used]); fy = remap([stations[s]["lat"] for s in used])
        for f in feats:
            g = f["geometry"]
            if g["type"] == "Point":
                g["coordinates"] = [fx(g["coordinates"][0]), fy(g["coordinates"][1])]
            else:
                g["coordinates"] = [[fx(x), fy(y)] for x, y in g["coordinates"]]
    json.dump({"type": "FeatureCollection", "features": feats}, open(out, "w"))
    merged = sum(1 for k, v in node_of.items() if k != v)
    print(f"{out}: {len(used)} stations, {n_edges} edges, {merged} stations merged into a neighbour", file=sys.stderr)


main()
