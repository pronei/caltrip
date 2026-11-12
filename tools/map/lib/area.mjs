// What the Area tier draws around a station, from the routes that stop within 350 m of it (issue #25):
//
// - Light rail as it runs, with its stops.
// - Rail and bus routes merged into the corridors they share: a route that runs along a busier one for most of its
//   length near the station becomes part of that line, labelled with both names ("22 · Rapid 522") and drawn
//   along the busier one's shape.
// - Bus corridors only where they matter: the busiest, and any other with at least 40% of its trips, two at most.
// - Rail and bus corridors clipped to 1.5 km around the station, each with a stop marker: the rail stops near the
//   station, and for a bus corridor the point on it nearest the station. Bus corridors, and rail that runs on the
//   Caltrain tracks (ACE, Capitol Corridor), are flagged `dashed` and drawn 2.5 px dashed.
import { boxAround, clipLine, distance, nearestOnLine, projector, round6 } from "./geo.mjs";

const proj = projector(37.4);
const CLIP_HALF_BOX = 1500;
/** A route runs along another when this share of its length lies within SHARED_METRES of it. */
const SHARED_SHARE = 0.6;
const SHARED_METRES = 60;
const BUS_SHARE_OF_BUSIEST = 0.4;
const MAX_BUS_CORRIDORS = 2;
/** Stops closer than this are one place (ACE and Capitol Corridor share Diridon's platforms). */
const SAME_STOP_METRES = 60;

const linesOf = (f) => (f.geometry.type === "LineString" ? [f.geometry.coordinates] : f.geometry.coordinates);

/** Points every `step` metres along a feature's lines, so shares are by length, not by how a shape was simplified. */
function samples(f, step = 20) {
  const out = [];
  for (const l of linesOf(f)) {
    for (let i = 1; i < l.length; i++) {
      const n = Math.max(1, Math.ceil(distance(l[i - 1], l[i]) / step));
      for (let k = 0; k < n; k++) out.push([l[i - 1][0] + ((l[i][0] - l[i - 1][0]) * k) / n, l[i - 1][1] + ((l[i][1] - l[i - 1][1]) * k) / n]);
    }
  }
  return out;
}

/** Share of a's length within `metres` of any of b's lines. */
function shareAlong(a, b, metres = SHARED_METRES) {
  const pts = samples(a);
  if (!pts.length) return 0;
  const near = pts.filter((p) => linesOf(b).some((l) => l.length > 1 && nearestOnLine(l, p, proj).distance <= metres));
  return near.length / pts.length;
}

/** A route's name as a label: BART's per-direction and MVgo's per-run names folded ("Red-N" → "Red", "D - PM" → "D"). */
const shortLabel = (label) => label.replace(/-[NS]$/, "").replace(/ - .*$/, "");
const labelOf = (group) => [...new Set(group.map((f) => shortLabel(f.properties.label)))].join(" · ");

/** Groups routes of one kind: each joins the first busier route it mostly runs along. Busiest first in each group. */
function corridors(routes) {
  const sorted = [...routes].sort((a, b) => b.properties.trips - a.properties.trips);
  const groups = [];
  for (const r of sorted) {
    const g = groups.find((g) => shareAlong(r, g[0]) >= SHARED_SHARE);
    if (g) g.push(r);
    else groups.push([r]);
  }
  return groups;
}

function clipped(f, box) {
  const parts = linesOf(f).flatMap((l) => clipLine(l, box)).filter((l) => l.length > 1);
  if (!parts.length) return null;
  return parts.length === 1 ? { type: "LineString", coordinates: parts[0] } : { type: "MultiLineString", coordinates: parts };
}

/** The point on a feature's lines nearest to `at`. */
function nearestPoint(f, at) {
  let best = null;
  for (const l of linesOf(f)) {
    if (l.length < 2) continue;
    const n = nearestOnLine(l, at, proj);
    if (!best || n.distance < best.distance) {
      const [a, b] = [l[n.index], l[n.index + 1]];
      best = { distance: n.distance, at: round6([a[0] + (b[0] - a[0]) * n.t, a[1] + (b[1] - a[1]) * n.t]) };
    }
  }
  return best?.at;
}

/**
 * @param features the routes near a station (LineString/MultiLineString with route, label, agency, kind, trips)
 *                 and rail and light rail stops (Point with name, agency, kind, stop: true)
 * @param at the station, [lon, lat]
 * @param caltrain the Caltrain line, [lon, lat][]: rail that runs along it is drawn dashed
 */
export function areaFeatures(features, at, caltrain) {
  const box = boxAround(at, CLIP_HALF_BOX);
  const lines = features.filter((f) => f.geometry.type !== "Point");
  const stops = features.filter((f) => f.geometry.type === "Point");
  const out = [];

  // Light rail as it is.
  out.push(...lines.filter((f) => f.properties.kind === "lightrail"));
  out.push(...stops.filter((f) => f.properties.kind === "lightrail"));

  for (const kind of ["rail", "bus"]) {
    // Clip first: what matters is whether routes run together on screen, near the station.
    const near = lines.flatMap((f) => {
      const geometry = f.properties.kind === kind ? clipped(f, box) : null;
      return geometry ? [{ ...f, geometry }] : [];
    });
    let groups = corridors(near);
    const trips = (g) => g.reduce((n, f) => n + f.properties.trips, 0);
    if (kind === "bus") {
      groups.sort((a, b) => trips(b) - trips(a));
      groups = groups.filter((g) => trips(g) >= trips(groups[0]) * BUS_SHARE_OF_BUSIEST).slice(0, MAX_BUS_CORRIDORS);
    }
    for (const g of groups) {
      const geometry = g[0].geometry;
      const agencies = [...new Set(g.map((f) => f.properties.agency))];
      const dashed = kind === "bus" || shareAlong({ geometry }, { geometry: { type: "LineString", coordinates: caltrain } }) >= SHARED_SHARE;
      out.push({
        type: "Feature",
        properties: { route: g.map((f) => f.properties.route).join(" "), label: labelOf(g), agency: agencies.join(" · "), kind, trips: trips(g), dashed },
        geometry,
      });
      if (kind === "bus") {
        const stop = nearestPoint({ geometry }, at);
        if (stop) out.push({ type: "Feature", properties: { name: labelOf(g), agency: agencies.join(" · "), kind, stop: true }, geometry: { type: "Point", coordinates: stop } });
      }
    }
  }

  // Rail stops, one marker per place.
  const placed = [];
  for (const s of stops.filter((f) => f.properties.kind === "rail")) {
    const same = placed.find((p) => distance(p.geometry.coordinates, s.geometry.coordinates) < SAME_STOP_METRES);
    if (same) {
      if (!same.properties.agency.split(" · ").includes(s.properties.agency)) same.properties.agency += ` · ${s.properties.agency}`;
    } else placed.push({ ...s, properties: { ...s.properties } });
  }
  out.push(...placed);
  return out;
}
