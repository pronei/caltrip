#!/usr/bin/env python3
"""Throwaway data prep for the map-rework prototype (docs/design/map-rework). Not the real pipeline.

Reads public GTFS zips (BART, VTA, SF Bay Ferry) from a folder, the repo's Caltrain corridor, and, where a
feed could not be fetched, OpenStreetMap route relations through Overpass (Muni Metro, Golden Gate Ferry).
Writes data/network.geojson (lines) and data/stops.geojson (stations). Usage: build-data.py <gtfs-folder>
"""
import csv, io, json, math, os, sys, urllib.parse, urllib.request, zipfile
from collections import defaultdict

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "../../../.."))
SRC = sys.argv[1]
lines, stops = [], []


def rows(z, name):
    with z.open(name) as f:
        yield from csv.DictReader(io.TextIOWrapper(f, encoding="utf-8-sig"))


def length(c):
    return sum(math.hypot((c[i][0] - c[i - 1][0]) * math.cos(math.radians(c[i][1])), c[i][1] - c[i - 1][1]) for i in range(1, len(c)))


def simplify(c, tol):
    if len(c) < 3:
        return c
    keep = [False] * len(c)
    keep[0] = keep[-1] = True
    stack = [(0, len(c) - 1)]
    while stack:
        a, b = stack.pop()
        ax, ay, bx, by = *c[a], *c[b]
        dx, dy = bx - ax, by - ay
        n = math.hypot(dx, dy) or 1e-12
        worst, at = 0, None
        for i in range(a + 1, b):
            d = abs(dy * (c[i][0] - ax) - dx * (c[i][1] - ay)) / n
            if d > worst:
                worst, at = d, i
        if at is not None and worst > tol:
            keep[at] = True
            stack += [(a, at), (at, b)]
    return [p for p, k in zip(c, keep) if k]


def gtfs(zip_name, system, types, group=lambda r: r["route_id"], label=lambda r: r["route_short_name"] or r["route_long_name"], tol=0.00012, only=None):
    path = os.path.join(SRC, zip_name)
    if not os.path.exists(path) or os.path.getsize(path) < 5000:
        print(f"  {system}: no feed at {zip_name}")
        return False
    z = zipfile.ZipFile(path)
    routes = {r["route_id"]: r for r in rows(z, "routes.txt") if r["route_type"] in types and (only is None or only(r))}
    shape_of, trip_of_shape = defaultdict(set), {}
    for t in rows(z, "trips.txt"):
        if t["route_id"] in routes and t.get("shape_id"):
            shape_of[t["route_id"]].add(t["shape_id"])
            trip_of_shape.setdefault(t["shape_id"], t["trip_id"])
    wanted = set().union(*shape_of.values()) if shape_of else set()
    pts = defaultdict(list)
    if "shapes.txt" in z.namelist():
        for s in rows(z, "shapes.txt"):
            if s["shape_id"] in wanted:
                pts[s["shape_id"]].append((int(s["shape_pt_sequence"]), float(s["shape_pt_lon"]), float(s["shape_pt_lat"])))
    coords = {k: [(x, y) for _, x, y in sorted(v)] for k, v in pts.items()}
    # One line per group (a BART colour, a VTA line, a ferry route): its longest shape.
    best = {}
    for rid, r in routes.items():
        g = group(r)
        for sid in shape_of[rid]:
            if sid in coords and (g not in best or length(coords[sid]) > length(coords[best[g][1]])):
                best[g] = (r, sid)
    trips = {trip_of_shape[sid]: (g, r) for g, (r, sid) in best.items()}
    seq = defaultdict(list)
    for st in rows(z, "stop_times.txt"):
        if st["trip_id"] in trips:
            seq[st["trip_id"]].append((int(st["stop_sequence"]), st["stop_id"]))
    all_stops = {s["stop_id"]: s for s in rows(z, "stops.txt")}
    seen = set()
    for g, (r, sid) in sorted(best.items()):
        c = simplify(coords[sid], tol)
        lines.append({"type": "Feature", "properties": {"system": system, "line": label(r), "color": "#" + (r.get("route_color") or "888888")},
                      "geometry": {"type": "LineString", "coordinates": [[round(x, 5), round(y, 5)] for x, y in c]}})
    for trip, (g, r) in trips.items():
        for _, stop_id in sorted(seq[trip]):
            s = all_stops[stop_id]
            parent = all_stops.get(s.get("parent_station") or "", s)
            name = parent["stop_name"].replace(" Station", "").strip()
            if name in seen:
                continue
            seen.add(name)
            stops.append({"type": "Feature", "properties": {"system": system, "name": name},
                          "geometry": {"type": "Point", "coordinates": [round(float(parent["stop_lon"]), 5), round(float(parent["stop_lat"]), 5)]}})
    print(f"  {system}: {len(best)} lines, {len(seen)} stations")
    return True


def overpass(system, query, label, tol=0.00012):
    """Route relations from OpenStreetMap, each as one multi-line. Used only where a feed could not be fetched."""
    d = None
    for host in ("overpass-api.de", "overpass.kumi.systems", "overpass.private.coffee"):
        try:
            req = urllib.request.Request(f"https://{host}/api/interpreter", data=urllib.parse.urlencode({"data": query}).encode(), headers={"User-Agent": "map-prototype"})
            d = json.load(urllib.request.urlopen(req, timeout=60))
            break
        except Exception as e:
            print(f"  {system}: Overpass at {host} failed ({e})")
    if d is None:
        return False
    n, seen_names, seen_lines = 0, set(), set()
    for rel in d.get("elements", []):
        if rel.get("type") != "relation":
            continue
        name = label(rel.get("tags", {}))
        if not name or name in seen_lines:
            continue
        seen_lines.add(name)
        parts = [simplify([(p["lon"], p["lat"]) for p in m["geometry"]], tol) for m in rel.get("members", []) if m.get("type") == "way" and m.get("geometry")]
        if not parts:
            continue
        lines.append({"type": "Feature", "properties": {"system": system, "line": name, "color": rel["tags"].get("colour", "#888888"), "source": "osm"},
                      "geometry": {"type": "MultiLineString", "coordinates": [[[round(x, 5), round(y, 5)] for x, y in p] for p in parts]}})
        n += 1
        for m in rel.get("members", []):
            if m.get("type") == "node" and m.get("role", "").startswith(("stop", "platform")) and "lat" in m:
                key = (round(m["lon"], 3), round(m["lat"], 3))
                if key not in seen_names:
                    seen_names.add(key)
                    stops.append({"type": "Feature", "properties": {"system": system, "name": ""}, "geometry": {"type": "Point", "coordinates": [round(m["lon"], 5), round(m["lat"], 5)]}})
    print(f"  {system}: {n} lines from OpenStreetMap")
    return n > 0


# Caltrain, from the repo's own corridor file.
cor = json.load(open(os.path.join(ROOT, "apps/web/src/map/data/corridor.json")))
EXPRESS = {"san-francisco", "22nd-street", "south-san-francisco", "millbrae", "san-mateo", "hillsdale", "redwood-city", "palo-alto", "mountain-view", "sunnyvale", "san-jose-diridon"}
NAMES = {"22nd-street": "22nd Street", "south-san-francisco": "South San Francisco", "san-jose-diridon": "San Jose Diridon"}
lines.append({"type": "Feature", "properties": {"system": "caltrain", "line": "Caltrain", "color": "#15171c"}, "geometry": {"type": "LineString", "coordinates": cor["line"]}})
for s in cor["stations"]:
    stops.append({"type": "Feature", "properties": {"system": "caltrain", "id": s["id"], "name": NAMES.get(s["id"], s["id"].replace("-", " ").title()), "express": s["id"] in EXPRESS, "measure": s["measure"]},
                  "geometry": {"type": "Point", "coordinates": s["at"]}})
print(f"  caltrain: {len(cor['stations'])} stations")

gtfs("bart.zip", "bart", {"1", "0", "2"}, group=lambda r: r.get("route_color") or r["route_id"], label=lambda r: (r["route_short_name"] or r["route_long_name"]).split("-")[0])
gtfs("vta.zip", "vta", {"0"}, label=lambda r: r["route_long_name"] or r["route_short_name"], only=lambda r: not (r["route_long_name"] or "").startswith("Event"))
gtfs("sfbf.zip", "ferry", {"4"}, tol=0.0004, label=lambda r: r["route_long_name"] or r["route_short_name"])
if not gtfs("muni.zip", "muni", {"0"}, only=lambda r: r["route_short_name"] in {"J", "K", "L", "M", "N", "T"}):
    overpass("muni", '[out:json][timeout:60];relation["route"~"light_rail|tram"]["network"~"Muni"]["ref"~"^(J|K|L|M|N|T)$"](37.70,-122.52,37.82,-122.36);out geom;', lambda t: t.get("ref"))
if not gtfs("ggt.zip", "ferry", {"4"}, tol=0.0004):
    overpass("ferry", '[out:json][timeout:60];relation["route"="ferry"]["operator"~"Golden Gate"](37.75,-122.60,38.00,-122.35);out geom;', lambda t: t.get("name"), tol=0.0004)

for name, feats in (("network", lines), ("stops", stops)):
    p = os.path.join(HERE, "data", name + ".geojson")
    json.dump({"type": "FeatureCollection", "features": feats}, open(p, "w"), separators=(",", ":"))
    print(name, len(feats), "features,", os.path.getsize(p) // 1024, "KB")
