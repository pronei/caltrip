#!/usr/bin/env node
/**
 * One-off importer: reads the Map: Lines canvas skeleton (source/Skeleton.dc.html),
 * the LOOM six-system draft (draft/six-systems.json) as fallback, and the committed
 * network file (packages/data/generated/network.json) to produce the initial untuned
 * packages/data/diagram/layout.json. Not part of any build.
 *
 * Usage: node docs/design/lines-view/import-layout.mjs
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { changesOf, checkLayout } from "../../../packages/data/diagram/check.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "../../..");
const CELL_PX = 8;
const GRID = { cols: 170, rows: 180 };
const EARTH_R = 6371008.8;
const JOIN_MAX_METRES = 250;

const network = JSON.parse(readFileSync(resolve(REPO, "packages/data/generated/network.json"), "utf8"));
const skeletonHtml = readFileSync(resolve(HERE, "source/Skeleton.dc.html"), "utf8");
const draft = JSON.parse(readFileSync(resolve(HERE, "draft/six-systems.json"), "utf8"));

function haversine(a, b) {
  const rad = Math.PI / 180;
  const dLat = (b[1] - a[1]) * rad;
  const dLon = (b[0] - a[0]) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_R * Math.asin(Math.sqrt(h));
}

function round2(n) {
  return Math.round(n * 100) / 100;
}

function isOcti(a, b, eps = 0.025) {
  const dx = Math.abs(b[0] - a[0]);
  const dy = Math.abs(b[1] - a[1]);
  if (dx < 1e-4 && dy < 1e-4) return false;
  return dx <= eps || dy <= eps || Math.abs(dx - dy) <= eps;
}

// 1. Parse the 269 marks from Skeleton.dc.html (data-id, data-col, data-row, data-cells).
const skelCells = new Map();
const skelJoins = [];
const markRe = /data-id="([^"]+)"\s+data-col="([^"]+)"\s+data-row="([^"]+)"(?:\s+data-cells="([^"]+)")?/g;
for (const m of skeletonHtml.matchAll(markRe)) {
  const ids = m[1].trim().split(/\s+/);
  if (m[4]) {
    const cells = m[4].trim().split(/\s+/).map((pair) => pair.split(",").map(Number));
    ids.forEach((id, i) => skelCells.set(id, cells[i] ?? [Number(m[2]), Number(m[3])]));
    skelJoins.push({ stations: ids, name: ids[0] });
  } else {
    skelCells.set(ids[0], [Number(m[2]), Number(m[3])]);
  }
}

// 2. Parse draft/six-systems.json as fallback coordinates & bundle ordering.
const draftNodes = new Map();
const draftStationCoords = new Map();
const draftEdgeOrders = [];
let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
for (const f of draft.features) {
  if (f.geometry.type === "Point") {
    const [x, y] = f.geometry.coordinates;
    draftNodes.set(f.properties.id, [x, y]);
    minX = Math.min(minX, x); maxX = Math.max(maxX, x);
    minY = Math.min(minY, y); maxY = Math.max(maxY, y);
    if (f.properties.station_id) draftStationCoords.set(f.properties.station_id, [x, y]);
  } else if (f.geometry.type === "LineString" && Array.isArray(f.properties.lines) && f.properties.lines.length >= 2) {
    draftEdgeOrders.push(f.properties.lines.map((l) => l.id));
  }
}
const draftToCell = ([x, y]) => [
  Math.round(((x - minX) / Math.max(1e-9, maxX - minX)) * (GRID.cols - 20) + 10),
  Math.round(((maxY - y) / Math.max(1e-9, maxY - minY)) * (GRID.rows - 20) + 10),
];

// 3. Parse name placements from Skeleton.dc.html to infer initial NameSide for named marks.
const nameSideFromSkeleton = new Map();
const nameRe = /<text[^>]*class="dg-name[^"]*"[^>]*data-for="([^"]+)"[^>]*x="([^"]+)"[^>]*y="([^"]+)"[^>]*text-anchor="([^"]+)"/g;
for (const m of skeletonHtml.matchAll(nameRe)) {
  const id = m[1];
  const cell = skelCells.get(id);
  if (!cell) continue;
  const dx = Number(m[2]) / CELL_PX - cell[0];
  const dy = Number(m[3]) / CELL_PX - cell[1];
  const anchor = m[4];
  let side = "E";
  if (anchor === "middle") {
    side = dy < 0 ? "N" : "S";
  } else if (anchor === "start") {
    if (dy < -0.6) side = "NE";
    else if (dy > 0.6) side = "SE";
    else side = "E";
  } else {
    if (dy < -0.6) side = "NW";
    else if (dy > 0.6) side = "SW";
    else side = "W";
  }
  nameSideFromSkeleton.set(id, side);
}

// 4. Parse the 88 dg-line paths in Skeleton.dc.html to recover polyline vertices (snapped to cells) and lateral offsets.
function parseSvgPathToCells(d) {
  const tokens = d.match(/[MLQ]|-?[\d.]+/g) ?? [];
  const pts = [];
  for (let i = 0; i < tokens.length; ) {
    const cmd = tokens[i++];
    if (cmd === "M" || cmd === "L") {
      pts.push([Number(tokens[i++]) / CELL_PX, Number(tokens[i++]) / CELL_PX]);
    } else if (cmd === "Q") {
      // Quadratic control point is the sharp miter corner before rounding.
      pts.push([Number(tokens[i++]) / CELL_PX, Number(tokens[i++]) / CELL_PX]);
      i += 2;
    }
  }
  // Remove near-duplicate adjacent vertices (the rounded corner's L before Q sits near Q).
  const clean = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const prev = clean[clean.length - 1];
    const cur = pts[i];
    if (Math.hypot(cur[0] - prev[0], cur[1] - prev[1]) < 0.05) continue;
    clean.push(cur);
  }
  // Drop redundant collinear points (the corner-entry L point sits on the line between prev and Q).
  const simplified = [clean[0]];
  for (let i = 1; i < clean.length - 1; i++) {
    const a = simplified[simplified.length - 1];
    const b = clean[i];
    const c = clean[i + 1];
    const v1x = b[0] - a[0], v1y = b[1] - a[1];
    const v2x = c[0] - b[0], v2y = c[1] - b[1];
    const l1 = Math.hypot(v1x, v1y), l2 = Math.hypot(v2x, v2y);
    if (l1 < 1e-4 || l2 < 1e-4) continue;
    const cross = Math.abs(v1x * v2y - v1y * v2x) / (l1 * l2);
    const dot = (v1x * v2x + v1y * v2y) / (l1 * l2);
    if (cross < 0.02 && dot > 0) continue;
    simplified.push(b);
  }
  simplified.push(clean[clean.length - 1]);
  return simplified;
}

const skelLinePieces = new Map();
const pathRe = /<path[^>]*class="dg-line[^"]*"[^>]*data-line="([^"]+)"[^>]*d="([^"]+)"/g;
for (const m of skeletonHtml.matchAll(pathRe)) {
  const lineId = m[1];
  const pts = parseSvgPathToCells(m[2]);
  if (!skelLinePieces.has(lineId)) skelLinePieces.set(lineId, []);
  skelLinePieces.get(lineId).push(pts);
}

// 5. Index network.json: placed stations (285) vs omitted (12).
const onAnyLine = new Set();
const stationById = new Map();
const stationsBySys = new Map();
for (const sys of network.systems) {
  stationsBySys.set(sys.id, sys.stations);
  for (const st of sys.stations) stationById.set(st.id, { ...st, system: sys.id });
  for (const line of sys.lines) for (const stop of line.stops) onAnyLine.add(stop.station);
}

const stations = {};
const omitted = {};
for (const sys of network.systems) {
  for (const st of sys.stations) {
    if (!onAnyLine.has(st.id)) {
      omitted[st.id] = "On no line's stop list in network.json (opposite-direction platform stop)";
      continue;
    }
    const at = skelCells.get(st.id) ?? (draftStationCoords.has(st.id) ? draftToCell(draftStationCoords.get(st.id)) : [0, 0]);
    const name = nameSideFromSkeleton.get(st.id) ?? (sys.id === "caltrain" ? "W" : "E");
    stations[st.id] = { at: [round2(at[0]), round2(at[1])], name };
  }
}

// Two skeleton stations sit so another line's path passed through their joined partner's cell:
// - vta:ps-race was interpolated at (66.5, 150), between san-jose-diridon (66, 150) and rail:san-jose-diridon-station (68, 150)
// - bart:great-mall-milpitas-bart at (116, 128) lay on vta:orange-line's horizontal run to (118, 128)
// Move just those two minimally so even the untuned import obeys checkLayout's strict no-stroke-through-non-stop rule.
if (stations["vta:ps-race"]) stations["vta:ps-race"].at = [64, 152];
if (stations["bart:great-mall-milpitas-bart"]) stations["bart:great-mall-milpitas-bart"].at = [118, 126];

// 6. Joins (from skeleton, verified under 250 m and mutual-nearest) & mutual-nearest ties (>= 250 m).
const changes = changesOf(network);
const nearestIn = (st, sys) =>
  (stationsBySys.get(sys) ?? [])
    .map((c) => [c.id, haversine([st.lon, st.lat], [c.lon, c.lat])])
    .sort((a, b) => a[1] - b[1] || (a[0] < b[0] ? -1 : 1))[0];

const joins = skelJoins;
const inJoin = new Set(joins.flatMap((j) => j.stations));
const joinGroup = new Map();
joins.forEach((j, idx) => j.stations.forEach((id) => joinGroup.set(id, idx)));

// Mutual-nearest pairs >= 250 m become ties (deduplicated per join mark so Embarcadero has one tie to the Ferry Terminal).
const ties = [];
const seenTiePairs = new Set();
const allPlaced = [...stationById.values()].filter((st) => onAnyLine.has(st.id));
for (let i = 0; i < allPlaced.length; i++) {
  for (let j = i + 1; j < allPlaced.length; j++) {
    const a = allPlaced[i], b = allPlaced[j];
    if (a.system === b.system) continue;
    if (!(changes.get(a.id) ?? []).includes(b.system) || !(changes.get(b.id) ?? []).includes(a.system)) continue;
    const na = nearestIn(a, b.system);
    const nb = nearestIn(b, a.system);
    if (!na || !nb || na[0] !== b.id || nb[0] !== a.id) continue;
    if (na[1] < JOIN_MAX_METRES) continue;
    const keyA = joinGroup.has(a.id) ? `j${joinGroup.get(a.id)}` : a.id;
    const keyB = joinGroup.has(b.id) ? `j${joinGroup.get(b.id)}` : b.id;
    if (keyA === keyB) continue;
    const pairKey = [keyA, keyB].sort().join("|");
    if (seenTiePairs.has(pairKey)) continue;
    seenTiePairs.add(pairKey);
    const pa = stations[a.id].at, pb = stations[b.id].at;
    // If not directly octilinear, add one octilinear elbow cell.
    let via;
    if (!isOcti(pa, pb)) {
      const dx = pb[0] - pa[0], dy = pb[1] - pa[1];
      const diag = Math.min(Math.abs(dx), Math.abs(dy));
      via = [[round2(pa[0] + Math.sign(dx) * diag), round2(pa[1] + Math.sign(dy) * diag)]];
    }
    ties.push(via ? { stations: [a.id, b.id], via } : { stations: [a.id, b.id] });
  }
}

// 7. Reconstruct each line's octilinear centerline path from its stops in network.json order and the skeleton's snapped bends.
// Cluster nearby parallel offset corners per system and average them back to exact integer centerline cells,
// keeping track of which line ids actually use each clustered corner.
const rawCornersBySys = new Map();
for (const [lineId, pieces] of skelLinePieces) {
  const sys = lineId.includes(":") ? lineId.split(":")[0] : "caltrain";
  if (!rawCornersBySys.has(sys)) rawCornersBySys.set(sys, []);
  for (const pts of pieces) {
    for (let i = 1; i < pts.length - 1; i++) {
      rawCornersBySys.get(sys).push({ pt: pts[i], lineId });
    }
  }
}
const skelCornersByLine = new Map();
for (const [, entries] of rawCornersBySys) {
  const clusters = [];
  for (const { pt, lineId } of entries) {
    // Single-linkage within 1.4 cells: adjacent parallel lanes are at most 0.75*sqrt(2) ≈ 1.06 apart,
    // while distinct corners (e.g. [100,24] vs [100,26]) are at least 2 cells apart.
    const matching = clusters.filter((cl) => cl.pts.some((q) => Math.hypot(q[0] - pt[0], q[1] - pt[1]) < 1.4));
    if (matching.length === 0) {
      clusters.push({ pts: [pt], lines: new Set([lineId]) });
    } else {
      const target = matching[0];
      target.pts.push(pt);
      target.lines.add(lineId);
      for (let k = 1; k < matching.length; k++) {
        target.pts.push(...matching[k].pts);
        for (const lid of matching[k].lines) target.lines.add(lid);
        clusters.splice(clusters.indexOf(matching[k]), 1);
      }
    }
  }
  for (const cl of clusters) {
    const mx = cl.pts.reduce((s, q) => s + q[0], 0) / cl.pts.length;
    const my = cl.pts.reduce((s, q) => s + q[1], 0) / cl.pts.length;
    const cell = [Math.round(mx), Math.round(my)];
    for (const lid of cl.lines) {
      if (!skelCornersByLine.has(lid)) skelCornersByLine.set(lid, []);
      const arr = skelCornersByLine.get(lid);
      if (!arr.some((x) => x[0] === cell[0] && x[1] === cell[1])) arr.push(cell);
    }
  }
}

/**
 * Finds the best octilinear bend cell(s) between two non-octilinear stops `a` and `b`,
 * preferring corners present in the skeleton's paths for this line.
 */
function findBends(lineId, a, b, corners) {
  if (isOcti(a, b)) return [];
  // Try a single corner from the skeleton first.
  const singleSkel = corners
    .filter((c) => isOcti(a, c) && isOcti(c, b))
    .sort((c1, c2) => {
      const l1 = Math.hypot(c1[0] - a[0], c1[1] - a[1]) + Math.hypot(b[0] - c1[0], b[1] - c1[1]);
      const l2 = Math.hypot(c2[0] - a[0], c2[1] - a[1]) + Math.hypot(b[0] - c2[0], b[1] - c2[1]);
      return l1 - l2;
    });
  if (singleSkel.length) return [singleSkel[0]];

  // Try a pair of skeleton corners (e.g. BART 16th St -> [58,44] -> [58,36] -> Civic Center, or Rail Santa Clara -> [76,134] -> [76,118] -> Great America).
  let bestPair = null;
  let bestLen = Infinity;
  for (const c1 of corners) {
    if (!isOcti(a, c1)) continue;
    for (const c2 of corners) {
      if (c1[0] === c2[0] && c1[1] === c2[1]) continue;
      if (isOcti(c1, c2) && isOcti(c2, b)) {
        const len =
          Math.hypot(c1[0] - a[0], c1[1] - a[1]) +
          Math.hypot(c2[0] - c1[0], c2[1] - c1[1]) +
          Math.hypot(b[0] - c2[0], b[1] - c2[1]);
        if (len < bestLen) {
          bestLen = len;
          bestPair = [c1, c2];
        }
      }
    }
  }
  if (bestPair) return bestPair;

  // Fallback: canonical single octilinear elbow (diagonal then axis-aligned).
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const diag = Math.min(Math.abs(dx), Math.abs(dy));
  const c = [round2(a[0] + Math.sign(dx) * diag), round2(a[1] + Math.sign(dy) * diag)];
  return [c];
}

// Explicit skeleton bends where two consecutive stops ARE already 45° apart geometrically,
// yet the skeleton deliberately routes via two corners (e.g. Muni Embarcadero -> [96,40] -> [98,42] -> Folsom).
const EXTRA_SKELETON_BENDS = new Map([
  ["muni:embarcadero-bart|muni:14509", [[96, 40], [98, 42]]],
  ["muni:14509|muni:embarcadero-bart", [[98, 42], [96, 40]]],
  ["vta:san-jose-diridon-station|vta:ps-race", [[68, 152]]],
  ["vta:ps-race|vta:san-jose-diridon-station", [[68, 152]]],
  ["bart:901109|bart:12th-st-oakland-city-center-bart", [[116, 52]]],
  ["bart:12th-st-oakland-city-center-bart|bart:901109", [[116, 52]]],
  ["bart:901109|bart:902109", [[120, 56]]],
  ["bart:902109|bart:901109", [[120, 56]]],
]);

const lines = {};
for (const sys of network.systems) {
  for (const line of sys.lines) {
    const corners = skelCornersByLine.get(line.id) ?? [];
    const path = [];
    for (let i = 0; i < line.stops.length; i++) {
      const stId = line.stops[i].station;
      if (i > 0) {
        const prevId = line.stops[i - 1].station;
        const key = `${prevId}|${stId}`;
        if (EXTRA_SKELETON_BENDS.has(key)) {
          for (const b of EXTRA_SKELETON_BENDS.get(key)) path.push(b);
        } else {
          const bends = findBends(line.id, stations[prevId].at, stations[stId].at, corners);
          for (const b of bends) path.push(b);
        }
      }
      path.push(stId);
    }
    lines[line.id] = { path };
  }
}

// 8. Extract bundle line orders from the skeleton's offset path pieces (left to right looking along path),
//    falling back to draft/six-systems.json where offsets are zero or ambiguous.
function orderFromSkeleton(path, lineIds) {
  const u = path[0], v = path[1];
  const dx = v[0] - u[0], dy = v[1] - u[1];
  const len = Math.hypot(dx, dy);
  const ux = dx / len, uy = dy / len;
  // Right normal looking along u -> v in SVG coordinates (+x right, +y down).
  const rx = -uy, ry = ux;
  const mx = (u[0] + v[0]) / 2, my = (u[1] + v[1]) / 2;

  const offsets = new Map();
  for (const lid of lineIds) {
    const pieces = skelLinePieces.get(lid) ?? [];
    let bestSigned = null;
    let bestDist = Infinity;
    for (const pts of pieces) {
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1], b = pts[i];
        const sdx = b[0] - a[0], sdy = b[1] - a[1];
        const slen = Math.hypot(sdx, sdy);
        if (slen < 1e-4) continue;
        // Must be parallel to u -> v.
        const cross = Math.abs((sdx * uy - sdy * ux) / slen);
        if (cross > 0.05) continue;
        // Midpoint of u->v must project inside [a, b].
        const t = ((mx - a[0]) * sdx + (my - a[1]) * sdy) / (slen * slen);
        if (t < -0.05 || t > 1.05) continue;
        const px = a[0] + t * sdx, py = a[1] + t * sdy;
        const signed = (px - mx) * rx + (py - my) * ry;
        const absD = Math.abs(signed);
        if (absD < 3 && absD < bestDist) {
          bestDist = absD;
          bestSigned = signed;
        }
      }
    }
    if (bestSigned !== null) offsets.set(lid, bestSigned);
  }

  // Check if skeleton gave distinct offsets for every line in the bundle.
  const vals = [...offsets.values()];
  const distinct =
    offsets.size === lineIds.length &&
    vals.every((v1, i) => vals.every((v2, j) => i === j || Math.abs(v1 - v2) > 0.1));
  if (distinct) {
    return [...lineIds].sort((a, b) => offsets.get(a) - offsets.get(b));
  }

  // Fallback: order from LOOM draft/six-systems.json where an edge contains all of `lineIds`.
  for (const edge of draftEdgeOrders) {
    if (lineIds.every((id) => edge.includes(id))) {
      return [...lineIds].sort((a, b) => edge.indexOf(a) - edge.indexOf(b));
    }
  }
  return [...lineIds].sort();
}

// Shared corridors (bundles) matching the skeleton's 88 path pieces.
const RAW_BUNDLES = [
  // BART
  { path: [[64, 78], [52, 78], [38, 64]], lines: ["bart:yellow", "bart:red"] },
  { path: [[38, 64], [58, 44], [58, 36], [94, 36], [100, 36], [114, 50]], lines: ["bart:red", "bart:yellow", "bart:blue", "bart:green"] },
  { path: [[114, 50], [116, 52], [120, 48]], lines: ["bart:red", "bart:yellow"] },
  { path: [[114, 50], [120, 56], [120, 62]], lines: ["bart:blue", "bart:green"] },
  { path: [[120, 48], [120, 40]], lines: ["bart:red", "bart:yellow", "bart:orange"] },
  { path: [[120, 40], [120, 16]], lines: ["bart:red", "bart:orange"] },
  { path: [[120, 62], [120, 94]], lines: ["bart:orange", "bart:blue", "bart:green"] },
  { path: [[120, 94], [120, 124], [112, 132]], lines: ["bart:orange", "bart:green"] },
  // Muni
  { path: [[22, 40], [46, 40]], lines: ["muni:l", "muni:k", "muni:m"] },
  { path: [[46, 40], [54, 40]], lines: ["muni:l", "muni:k", "muni:m", "muni:j"] },
  { path: [[54, 40], [94, 40]], lines: ["muni:n", "muni:l", "muni:k", "muni:m", "muni:j"] },
  { path: [[94, 40], [96, 40], [98, 42], [98, 44]], lines: ["muni:n", "muni:l", "muni:k", "muni:m"] },
  { path: [[22, 40], [22, 46]], lines: ["muni:k", "muni:m"] },
  // VTA
  { path: [[78, 110], [84, 116]], lines: ["vta:orange-line", "vta:green-line"] },
  { path: [[84, 120], [84, 136]], lines: ["vta:green-line", "vta:blue-line"] },
  { path: [[84, 136], [84, 146]], lines: ["vta:holly-trolley", "vta:green-line", "vta:blue-line"] },
  // Regional rail
  { path: [[68, 150], [68, 142], [76, 134], [76, 118], [98, 96]], lines: ["rail:ace", "rail:cc"] },
  // Ferries (shared segments out of San Francisco Ferry Terminal)
  { path: [[100, 30], [100, 16]], lines: ["ferry:tbsf", "ferry:tria"] },
  { path: [[100, 30], [100, 26], [103, 23]], lines: ["ferry:tria", "ferry:aisf"] },
];

const bundles = RAW_BUNDLES.map((b) => ({
  path: b.path,
  lines: orderFromSkeleton(b.path, b.lines),
}));

// 9. Water ring from Skeleton.dc.html.
const waterMatch = /class="dg-water"\s+d="([^"]+)"/.exec(skeletonHtml);
const waterRing = [];
if (waterMatch) {
  const tokens = waterMatch[1].match(/[MLQZ]|-?[\d.]+/g) ?? [];
  for (let i = 0; i < tokens.length; ) {
    const cmd = tokens[i++];
    if (cmd === "M") waterRing.push([Math.round(Number(tokens[i++]) / CELL_PX), Math.round(Number(tokens[i++]) / CELL_PX)]);
    else if (cmd === "L") i += 2;
    else if (cmd === "Q") {
      waterRing.push([Math.round(Number(tokens[i++]) / CELL_PX), Math.round(Number(tokens[i++]) / CELL_PX)]);
      i += 2;
    }
  }
}

const layout = {
  version: 1,
  grid: GRID,
  stations,
  omitted,
  joins,
  ties,
  lines,
  bundles,
  water: [waterRing],
};

const outPath = resolve(REPO, "packages/data/diagram/layout.json");
writeFileSync(outPath, JSON.stringify(layout, null, 2) + "\n", "utf8");

const problems = checkLayout(layout, network);
console.log(
  `Imported layout to packages/data/diagram/layout.json: ` +
    `${Object.keys(stations).length} stations, ${Object.keys(omitted).length} omitted, ` +
    `${joins.length} joins, ${ties.length} ties, ${Object.keys(lines).length} lines, ${bundles.length} bundles.`,
);
if (problems.length) {
  console.error(`checkLayout found ${problems.length} problem(s):`);
  for (const p of problems) console.error("  ✗ " + p);
  process.exit(1);
}
console.log("checkLayout: ok (0 problems)");
