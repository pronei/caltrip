#!/usr/bin/env python3
"""Every line's stops in order, from packages/data/generated/network.json, as Markdown for a designer to read.

usage: list-stops.py network.json > lines-and-stops.md

A station's "change for" is worked out by the app's own rule (apps/web/src/baymap/server.ts, changesOf): another
system's station within 450 m, and for Caltrain the network file's interchanges. The built /map/network.json is
the authority; this is a reading copy.
"""
import json
import math
import sys

SYSTEMS = ["caltrain", "bart", "vta", "muni", "ferry", "rail"]
NAME = {"caltrain": "Caltrain", "bart": "BART", "vta": "VTA light rail", "muni": "Muni Metro", "ferry": "Ferries", "rail": "Regional rail"}
CHANGE_METRES = 450


def metres(a, b):
    la1, la2 = math.radians(a[1]), math.radians(b[1])
    h = math.sin((la2 - la1) / 2) ** 2 + math.cos(la1) * math.cos(la2) * math.sin(math.radians(b[0] - a[0]) / 2) ** 2
    return 2 * 6371008.8 * math.asin(math.sqrt(h))


net = json.load(open(sys.argv[1]))
systems = {s["id"]: s for s in net["systems"]}
at = lambda st: (st["lon"], st["lat"])
found = {}
add = lambda sid, to: found.setdefault(sid, set()).add(to)
caltrain = systems["caltrain"]["stations"]
others = [systems[i] for i in SYSTEMS if i != "caltrain" and i in systems]
for s in others:
    for x in s["stations"]:
        for o in others:
            if o is not s and any(metres(at(x), at(y)) <= CHANGE_METRES for y in o["stations"]):
                add(x["id"], o["id"])
        if any(s["id"] in net["interchanges"].get(c["id"], []) and metres(at(x), at(c)) <= CHANGE_METRES for c in caltrain):
            add(x["id"], "caltrain")
for c in caltrain:
    for sid in net["interchanges"].get(c["id"], []):
        add(c["id"], sid)
        near = sorted(((metres(at(c), at(x)), x["id"]) for x in systems.get(sid, {}).get("stations", [])))
        if near:
            add(near[0][1], "caltrain")

out = []
total = sum(len(s["stations"]) for s in net["systems"])
lines = sum(len(s["lines"]) for s in net["systems"])
out.append("# Every line, stop by stop\n")
out.append(f"A reading copy of the network file for the Lines canvas: {total} stations on {lines} lines, from `packages/data/generated/network.json` (feed version `{net['about']['version']}`, built {net['about']['built']}), written by `spike/list-stops.py`. Names are the feed's own; the app drops a trailing \"BART\" or \"Station\" when it shows them. Rank 0 is a system's busiest third and its places to change, rank 2 its quietest (`docs/map.md` › Stations by rank). \"Change for\" is the app's rule: another system's station within 450 m, and for Caltrain the stations the network file names. Nothing here is typed by hand.\n")
for sid in SYSTEMS:
    s = systems.get(sid)
    if not s:
        continue
    by = {st["id"]: st for st in s["stations"]}
    out.append(f"## {NAME[sid]}: {len(s['lines'])} {'line' if len(s['lines']) == 1 else 'lines'}, {len(s['stations'])} stations\n")
    listed = set()
    for line in sorted(s["lines"], key=lambda l: l["name"]):
        colour = line["color"] or "none published (its system's colour)"
        out.append(f"### {line['name']} · `{line['id']}` · {colour} · {len(line['stops'])} stops · {line['lengthM'] / 1000:.1f} km\n")
        for n, stop in enumerate(line["stops"], 1):
            st = by[stop["station"]]
            listed.add(st["id"])
            change = ", ".join(NAME[c] for c in SYSTEMS if c in found.get(st["id"], ()))
            out.append(f"{n}. {st['name']} · `{st['id']}` · rank {st['rank']}" + (f" · change for {change}" if change else ""))
        out.append("")
    rest = [st for st in s["stations"] if st["id"] not in listed]
    if rest:
        out.append(f"### On no line's list: {len(rest)}\n")
        out.append("A line's list is one direction's. These are stops only the other direction's trips call at; the map puts each on the line that runs past it.\n")
        for st in sorted(rest, key=lambda x: x["name"]):
            out.append(f"- {st['name']} · `{st['id']}` · rank {st['rank']}")
        out.append("")
print("\n".join(out).rstrip() + "\n")
