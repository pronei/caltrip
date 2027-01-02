// Checks packages/data/diagram/layout.json against packages/data/generated/network.json with no network.
// Plain ESM so tools/map/check-assets.mjs and @caltrip/data/diagram share the exact same rules.

import { BUILT_SYSTEMS } from "../src/core/registry.ts";

const NAME_SIDES = new Set(["N", "NE", "E", "SE", "S", "SW", "W", "NW"]);
const CHANGE_METRES = 450;
const EARTH_R = 6371008.8;
const OCTI_EPS = 0.025;
const CELL_EPS = 1e-4;
const SEG_EPS = 0.05;

/** Haversine distance in metres (matches apps/web/src/map/geo.ts and tools/map/lib/geo.mjs). */
function distance(a, b) {
  const rad = Math.PI / 180;
  const dLat = (b[1] - a[1]) * rad;
  const dLon = (b[0] - a[0]) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_R * Math.asin(Math.sqrt(h));
}

/**
 * The other systems a rider can change to at each station, by station id — exact mirror of
 * apps/web/src/baymap/server.ts › changesOf so the layout check needs no app imports.
 */
export function changesOf(network) {
  const found = new Map();
  const add = (id, to) => {
    let set = found.get(id);
    if (!set) {
      set = new Set();
      found.set(id, set);
    }
    set.add(to);
  };
  const caltrain = network.systems.find((s) => s.id === "caltrain")?.stations ?? [];
  const others = network.systems.filter((s) => s.id !== "caltrain");
  for (const s of others) {
    for (const x of s.stations) {
      const p = [x.lon, x.lat];
      for (const o of others) {
        if (o !== s && o.stations.some((y) => distance(p, [y.lon, y.lat]) <= CHANGE_METRES)) add(x.id, o.id);
      }
      if (caltrain.some((c) => (network.interchanges[c.id] ?? []).includes(s.id) && distance(p, [c.lon, c.lat]) <= CHANGE_METRES)) {
        add(x.id, "caltrain");
      }
    }
  }
  for (const c of caltrain) {
    for (const id of network.interchanges[c.id] ?? []) {
      add(c.id, id);
      const near = (others.find((s) => s.id === id)?.stations ?? [])
        .map((x) => [x.id, distance([c.lon, c.lat], [x.lon, x.lat])])
        .sort((a, b) => a[1] - b[1] || (a[0] < b[0] ? -1 : 1))[0];
      if (near) add(near[0], "caltrain");
    }
  }
  return new Map([...found].map(([id, set]) => [id, BUILT_SYSTEMS.map((s) => s.id).filter((sys) => set.has(sys))]));
}

function isCell(c, grid) {
  return (
    Array.isArray(c) &&
    c.length === 2 &&
    typeof c[0] === "number" &&
    typeof c[1] === "number" &&
    Number.isFinite(c[0]) &&
    Number.isFinite(c[1]) &&
    c[0] >= 0 &&
    c[0] <= grid.cols &&
    c[1] >= 0 &&
    c[1] <= grid.rows
  );
}

function isOctilinear(a, b) {
  const dx = Math.abs(b[0] - a[0]);
  const dy = Math.abs(b[1] - a[1]);
  if (dx < CELL_EPS && dy < CELL_EPS) return false;
  return dx <= OCTI_EPS || dy <= OCTI_EPS || Math.abs(dx - dy) <= OCTI_EPS;
}

/** True when point `p` lies on the closed segment `[a, b]` within `eps` cells. */
function onSegment(p, a, b, eps = SEG_EPS) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy;
  if (len2 < 1e-9) return Math.hypot(p[0] - a[0], p[1] - a[1]) <= eps;
  const t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2;
  if (t < -eps / Math.sqrt(len2) || t > 1 + eps / Math.sqrt(len2)) return false;
  const cx = a[0] + Math.max(0, Math.min(1, t)) * dx;
  const cy = a[1] + Math.max(0, Math.min(1, t)) * dy;
  return Math.hypot(p[0] - cx, p[1] - cy) <= eps;
}

/** True when segment `[u, v]` is covered by a contiguous (possibly multi-vertex collinear) sub-run of `poly` in either direction. */
function segmentInPolyline(u, v, poly) {
  const dx = v[0] - u[0];
  const dy = v[1] - u[1];
  const len = Math.hypot(dx, dy);
  if (len < CELL_EPS) return false;
  const ux = dx / len;
  const uy = dy / len;
  // Collect all collinear intervals on `poly` that lie on the infinite line through u->v.
  const intervals = [];
  for (let i = 1; i < poly.length; i++) {
    const a = poly[i - 1];
    const b = poly[i];
    const da = Math.abs((a[0] - u[0]) * uy - (a[1] - u[1]) * ux);
    const db = Math.abs((b[0] - u[0]) * uy - (b[1] - u[1]) * ux);
    if (da > SEG_EPS || db > SEG_EPS) continue;
    const ta = (a[0] - u[0]) * ux + (a[1] - u[1]) * uy;
    const tb = (b[0] - u[0]) * ux + (b[1] - u[1]) * uy;
    const lo = Math.min(ta, tb);
    const hi = Math.max(ta, tb);
    if (hi < -SEG_EPS || lo > len + SEG_EPS) continue;
    intervals.push([Math.max(0, lo), Math.min(len, hi)]);
  }
  if (!intervals.length) return false;
  intervals.sort((a, b) => a[0] - b[0]);
  let covered = 0;
  for (const [lo, hi] of intervals) {
    if (lo > covered + SEG_EPS) return false;
    if (hi > covered) covered = hi;
  }
  return covered >= len - SEG_EPS;
}

/**
 * Validates `layout` against `network`. Returns one plain-language message per fault (empty array when valid).
 * Every missing or extra id is named with instructions for updating packages/data/diagram/layout.json.
 */
export function checkLayout(layout, network) {
  const problems = [];
  if (!layout || typeof layout !== "object") {
    return ["diagram layout: layout.json is missing or not an object"];
  }
  if (layout.version !== 1) {
    problems.push(`diagram layout: expected version 1, got ${JSON.stringify(layout.version)}`);
  }
  const grid = layout.grid;
  if (!grid || !Number.isFinite(grid.cols) || !Number.isFinite(grid.rows) || grid.cols <= 0 || grid.rows <= 0) {
    problems.push("diagram layout: grid must specify positive finite { cols, rows }");
    return problems;
  }

  // Index the network file.
  const stationsBySys = new Map();
  const stationMeta = new Map();
  const networkLines = new Map();
  const onAnyLine = new Set();

  for (const sys of network.systems ?? []) {
    stationsBySys.set(sys.id, sys.stations);
    for (const st of sys.stations) {
      stationMeta.set(st.id, { ...st, system: sys.id });
    }
    for (const line of sys.lines) {
      networkLines.set(line.id, { ...line, system: sys.id });
      for (const stop of line.stops) onAnyLine.add(stop.station);
    }
  }

  const placed = layout.stations && typeof layout.stations === "object" ? layout.stations : {};
  const omitted = layout.omitted && typeof layout.omitted === "object" ? layout.omitted : {};
  const linesObj = layout.lines && typeof layout.lines === "object" ? layout.lines : {};

  // 1. Station coverage & omitted list.
  for (const [id, meta] of stationMeta) {
    const inPlaced = Object.prototype.hasOwnProperty.call(placed, id);
    const inOmitted = Object.prototype.hasOwnProperty.call(omitted, id);
    if (onAnyLine.has(id)) {
      if (!inPlaced) {
        problems.push(
          `diagram layout: station ${id} (${meta.name}) is missing — place it in packages/data/diagram/layout.json under stations with { at: [col, row], name } and add it to its line paths`,
        );
      }
      if (inOmitted) {
        problems.push(
          `diagram layout: station ${id} (${meta.name}) is listed in omitted, but a line stops at it — remove it from omitted and place it in stations`,
        );
      }
    } else {
      if (inPlaced) {
        problems.push(
          `diagram layout: station ${id} (${meta.name}) is placed in stations, but no line stops at it — move it to omitted with a reason`,
        );
      }
      if (!inOmitted) {
        problems.push(
          `diagram layout: station ${id} (${meta.name}) is on no line — list it in packages/data/diagram/layout.json under omitted with its reason`,
        );
      }
    }
  }

  for (const id of Object.keys(placed)) {
    if (!stationMeta.has(id)) {
      problems.push(
        `diagram layout: station ${id} is not in network.json — remove it from stations, joins, ties and line paths in packages/data/diagram/layout.json`,
      );
    }
  }
  for (const [id, reason] of Object.entries(omitted)) {
    if (!stationMeta.has(id)) {
      problems.push(
        `diagram layout: omitted station ${id} is not in network.json — remove it from omitted in packages/data/diagram/layout.json`,
      );
    } else if (typeof reason !== "string" || !reason.trim()) {
      problems.push(`diagram layout: omitted station ${id} must state a non-empty reason`);
    }
  }

  // 2. Validate placed station entries and check that no two marks share a cell.
  const placedCells = [];
  for (const [id, entry] of Object.entries(placed)) {
    if (!entry || typeof entry !== "object") {
      problems.push(`diagram layout: station ${id} entry is malformed`);
      continue;
    }
    if (!isCell(entry.at, grid)) {
      problems.push(`diagram layout: station ${id} cell ${JSON.stringify(entry.at)} is outside the ${grid.cols}x${grid.rows} grid`);
    } else {
      for (const [otherId, otherCell] of placedCells) {
        if (Math.abs(otherCell[0] - entry.at[0]) <= CELL_EPS && Math.abs(otherCell[1] - entry.at[1]) <= CELL_EPS) {
          problems.push(`diagram layout: stations ${otherId} and ${id} share cell [${entry.at[0]}, ${entry.at[1]}]`);
        }
      }
      placedCells.push([id, entry.at]);
    }
    if (!NAME_SIDES.has(entry.name)) {
      problems.push(`diagram layout: station ${id} has invalid name side ${JSON.stringify(entry.name)} (use N, NE, E, SE, S, SW, W or NW)`);
    }
    if (entry.wrap !== undefined && !(Number.isInteger(entry.wrap) && entry.wrap >= 4)) {
      problems.push(`diagram layout: station ${id} has invalid wrap ${JSON.stringify(entry.wrap)} (a whole number of characters, 4 or more)`);
    }
  }

  // 3. Line coverage, stop order, octilinear runs, and no stroke through a non-stop station.
  for (const [id, line] of networkLines) {
    if (!Object.prototype.hasOwnProperty.call(linesObj, id)) {
      problems.push(
        `diagram layout: line ${id} (${line.name}) is missing — add its path to packages/data/diagram/layout.json under lines`,
      );
    }
  }
  for (const id of Object.keys(linesObj)) {
    if (!networkLines.has(id)) {
      problems.push(
        `diagram layout: line ${id} is not in network.json — remove it from lines and bundles in packages/data/diagram/layout.json`,
      );
    }
  }

  const linePolylines = new Map();
  for (const [lineId, entry] of Object.entries(linesObj)) {
    const netLine = networkLines.get(lineId);
    if (!netLine) continue;
    if (!entry || !Array.isArray(entry.path) || entry.path.length < 2) {
      problems.push(`diagram layout: line ${lineId} must have a path of at least 2 entries`);
      continue;
    }
    const stopIdsInPath = [];
    const poly = [];
    let pathOk = true;
    for (let i = 0; i < entry.path.length; i++) {
      const item = entry.path[i];
      if (typeof item === "string") {
        stopIdsInPath.push(item);
        const st = placed[item];
        if (!st || !isCell(st.at, grid)) {
          problems.push(`diagram layout: line ${lineId} references unplaced station ${item}`);
          pathOk = false;
        } else {
          poly.push(st.at);
        }
      } else if (isCell(item, grid)) {
        poly.push(item);
      } else {
        problems.push(`diagram layout: line ${lineId} path entry ${i} (${JSON.stringify(item)}) is neither a station id nor a valid grid cell`);
        pathOk = false;
      }
    }

    const expectedStops = netLine.stops.map((s) => s.station);
    if (
      stopIdsInPath.length !== expectedStops.length ||
      stopIdsInPath.some((id, idx) => id !== expectedStops[idx])
    ) {
      problems.push(
        `diagram layout: line ${lineId} stops do not match network.json in order (layout has ${stopIdsInPath.length}, network has ${expectedStops.length})`,
      );
    }

    if (entry.labels !== undefined) {
      if (!Array.isArray(entry.labels) || entry.labels.some((c) => !isCell(c, grid))) {
        problems.push(`diagram layout: line ${lineId} has invalid labels cells`);
      }
    }

    if (!pathOk || poly.length < 2) continue;
    linePolylines.set(lineId, poly);

    const stopSet = new Set(expectedStops);
    for (let i = 1; i < poly.length; i++) {
      const a = poly[i - 1];
      const b = poly[i];
      if (!isOctilinear(a, b)) {
        problems.push(
          `diagram layout: line ${lineId} segment [${a[0]}, ${a[1]}] -> [${b[0]}, ${b[1]}] is not horizontal, vertical or 45°`,
        );
      }
      for (const [sid, scell] of placedCells) {
        if (stopSet.has(sid)) continue;
        if (onSegment(scell, a, b)) {
          problems.push(
            `diagram layout: line ${lineId} segment [${a[0]}, ${a[1]}] -> [${b[0]}, ${b[1]}] passes through non-stop station ${sid} at [${scell[0]}, ${scell[1]}]`,
          );
        }
      }
    }
  }

  // 4. Joins and ties: every pair must be a genuine mutual-nearest connection in network.json.
  const changes = changesOf(network);
  const nearestInSystem = (station, targetSystem) => {
    const candidates = stationsBySys.get(targetSystem) ?? [];
    let bestId = null;
    let bestDist = Infinity;
    for (const c of candidates) {
      const d = distance([station.lon, station.lat], [c.lon, c.lat]);
      if (d < bestDist || (d === bestDist && (bestId === null || c.id < bestId))) {
        bestDist = d;
        bestId = c.id;
      }
    }
    return bestId;
  };
  const checkConnectionPair = (kind, aId, bId) => {
    const a = stationMeta.get(aId);
    const b = stationMeta.get(bId);
    if (!a || !b) return;
    if (a.system === b.system) {
      problems.push(`diagram layout: ${kind} (${aId}, ${bId}) links two stations of the same system (${a.system})`);
      return;
    }
    const aChanges = changes.get(aId) ?? [];
    const bChanges = changes.get(bId) ?? [];
    if (!aChanges.includes(b.system)) {
      problems.push(`diagram layout: ${kind} (${aId}, ${bId}) is not allowed — ${aId}'s change list does not include ${b.system}`);
      return;
    }
    if (!bChanges.includes(a.system)) {
      problems.push(`diagram layout: ${kind} (${aId}, ${bId}) is not allowed — ${bId}'s change list does not include ${a.system}`);
      return;
    }
    const nearB = nearestInSystem(a, b.system);
    if (nearB !== bId) {
      problems.push(`diagram layout: ${kind} (${aId}, ${bId}) is not allowed — ${aId}'s nearest ${b.system} station is ${nearB}, not ${bId}`);
      return;
    }
    const nearA = nearestInSystem(b, a.system);
    if (nearA !== aId) {
      problems.push(`diagram layout: ${kind} (${aId}, ${bId}) is not allowed — ${bId}'s nearest ${a.system} station is ${nearA}, not ${aId}`);
    }
  };

  const joinOf = new Map();
  const joins = Array.isArray(layout.joins) ? layout.joins : [];
  for (let idx = 0; idx < joins.length; idx++) {
    const j = joins[idx];
    if (!j || !Array.isArray(j.stations) || j.stations.length < 2) {
      problems.push(`diagram layout: join #${idx} must list at least 2 stations`);
      continue;
    }
    if (!j.stations.includes(j.name)) {
      problems.push(`diagram layout: join [${j.stations.join(", ")}] name "${j.name}" is not one of its stations`);
    }
    const seen = new Set();
    for (const sid of j.stations) {
      if (!placed[sid]) problems.push(`diagram layout: join #${idx} references unplaced station ${sid}`);
      if (seen.has(sid)) problems.push(`diagram layout: join #${idx} lists station ${sid} twice`);
      seen.add(sid);
      if (joinOf.has(sid)) problems.push(`diagram layout: station ${sid} appears in more than one join`);
      joinOf.set(sid, idx);
    }
    for (let i = 0; i < j.stations.length; i++) {
      for (let k = i + 1; k < j.stations.length; k++) {
        checkConnectionPair("join", j.stations[i], j.stations[k]);
      }
    }
  }

  const ties = Array.isArray(layout.ties) ? layout.ties : [];
  for (let idx = 0; idx < ties.length; idx++) {
    const t = ties[idx];
    if (!t || !Array.isArray(t.stations) || t.stations.length !== 2) {
      problems.push(`diagram layout: tie #${idx} must list a pair of stations`);
      continue;
    }
    const [aId, bId] = t.stations;
    if (!placed[aId]) problems.push(`diagram layout: tie #${idx} references unplaced station ${aId}`);
    if (!placed[bId]) problems.push(`diagram layout: tie #${idx} references unplaced station ${bId}`);
    if (aId === bId) {
      problems.push(`diagram layout: tie #${idx} connects ${aId} to itself`);
      continue;
    }
    if (joinOf.has(aId) && joinOf.get(aId) === joinOf.get(bId)) {
      problems.push(`diagram layout: tie (${aId}, ${bId}) links two stations already in the same join`);
    }
    checkConnectionPair("tie", aId, bId);

    const via = t.via ?? [];
    if (!Array.isArray(via) || via.some((c) => !isCell(c, grid))) {
      problems.push(`diagram layout: tie (${aId}, ${bId}) has invalid via cells`);
    } else if (placed[aId] && placed[bId] && isCell(placed[aId].at, grid) && isCell(placed[bId].at, grid)) {
      const pts = [placed[aId].at, ...via, placed[bId].at];
      for (let i = 1; i < pts.length; i++) {
        if (!isOctilinear(pts[i - 1], pts[i])) {
          problems.push(`diagram layout: tie (${aId}, ${bId}) segment [${pts[i - 1]}] -> [${pts[i]}] is not octilinear`);
        }
      }
    }
  }

  // 5. Bundles: octilinear paths, valid unique lines, each line actually runs all of the bundle's path.
  const bundles = Array.isArray(layout.bundles) ? layout.bundles : [];
  for (let idx = 0; idx < bundles.length; idx++) {
    const b = bundles[idx];
    if (!b || !Array.isArray(b.path) || b.path.length < 2 || !Array.isArray(b.lines) || b.lines.length < 2) {
      problems.push(`diagram layout: bundle #${idx} must have path (>= 2 cells) and lines (>= 2 line ids)`);
      continue;
    }
    let pathValid = true;
    for (let i = 0; i < b.path.length; i++) {
      if (!isCell(b.path[i], grid)) {
        problems.push(`diagram layout: bundle #${idx} cell ${i} is invalid`);
        pathValid = false;
      } else if (i > 0 && !isOctilinear(b.path[i - 1], b.path[i])) {
        problems.push(`diagram layout: bundle #${idx} segment [${b.path[i - 1]}] -> [${b.path[i]}] is not octilinear`);
        pathValid = false;
      }
    }
    if (b.label !== undefined && !isCell(b.label, grid)) {
      problems.push(`diagram layout: bundle #${idx} label cell is invalid`);
    }
    const seen = new Set();
    const systems = new Set();
    for (const lid of b.lines) {
      if (seen.has(lid)) problems.push(`diagram layout: bundle #${idx} lists line ${lid} twice`);
      seen.add(lid);
      const netLine = networkLines.get(lid);
      if (!netLine) {
        problems.push(`diagram layout: bundle #${idx} references unknown line ${lid}`);
        continue;
      }
      systems.add(netLine.system);
      if (pathValid) {
        const poly = linePolylines.get(lid);
        if (poly) {
          for (let i = 1; i < b.path.length; i++) {
            if (!segmentInPolyline(b.path[i - 1], b.path[i], poly)) {
              problems.push(`diagram layout: bundle #${idx} segment [${b.path[i - 1]}] -> [${b.path[i]}] is not on line ${lid}`);
            }
          }
        }
      }
    }
    if (systems.size > 1) {
      problems.push(`diagram layout: bundle #${idx} mixes systems (${[...systems].join(", ")})`);
    }
  }

  // 6. Water rings.
  if (!Array.isArray(layout.water) || layout.water.length === 0) {
    problems.push("diagram layout: water must contain at least one closed ring of cells");
  } else {
    for (let r = 0; r < layout.water.length; r++) {
      const ring = layout.water[r];
      if (!Array.isArray(ring) || ring.length < 3) {
        problems.push(`diagram layout: water ring #${r} must have at least 3 cells`);
      } else if (ring.some((c) => !isCell(c, grid))) {
        problems.push(`diagram layout: water ring #${r} has a cell outside the ${grid.cols}x${grid.rows} grid`);
      }
    }
  }

  return problems;
}
