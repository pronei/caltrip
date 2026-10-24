// Small planar geometry for corridor-sized data: metres on a local equirectangular projection.
const R = 6371008.8;
const rad = Math.PI / 180;

/** Projects [lon, lat] to metres around a reference latitude. Good to well under a metre across the corridor. */
export function projector(lat0) {
  const k = Math.cos(lat0 * rad) * R * rad;
  return { to: ([lon, lat]) => [lon * k, lat * R * rad], from: ([x, y]) => [x / k, y / (R * rad)] };
}

export function distance(a, b) {
  const x = (b[0] - a[0]) * rad * Math.cos(((a[1] + b[1]) / 2) * rad);
  const y = (b[1] - a[1]) * rad;
  return Math.hypot(x, y) * R;
}

/** Douglas–Peucker on projected points; tolerance in metres. */
export function simplify(coords, tolerance, proj) {
  if (coords.length < 3) return coords;
  const pts = coords.map(proj.to);
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    let max = 0, index = -1;
    for (let i = a + 1; i < b; i++) {
      const d = segmentDistance(pts[i], pts[a], pts[b]);
      if (d > max) (max = d), (index = i);
    }
    if (max > tolerance) {
      keep[index] = 1;
      stack.push([a, index], [index, b]);
    }
  }
  return coords.filter((_, i) => keep[i]);
}

function segmentDistance(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const len = dx * dx + dy * dy;
  const t = len ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len)) : 0;
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}

/**
 * Nearest point on a polyline: { index of the segment, t along it, distance in metres, measure from the start }.
 * Measures add up `distance()` per segment, the same way the web app measures the line (apps/web/src/map/geo.ts).
 */
export function nearestOnLine(coords, point, proj) {
  const p = proj.to(point);
  let best = { index: 0, t: 0, distance: Infinity, measure: 0 };
  let measure = 0;
  for (let i = 0; i < coords.length - 1; i++) {
    const a = proj.to(coords[i]), b = proj.to(coords[i + 1]);
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const len2 = dx * dx + dy * dy;
    const t = len2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2)) : 0;
    const d = Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
    const segment = distance(coords[i], coords[i + 1]);
    if (d < best.distance) best = { index: i, t, distance: d, measure: measure + t * segment };
    measure += segment;
  }
  return best;
}

/** Clips a polyline to a box [west, south, east, north], returning the parts inside, cut at the edges. */
export function clipLine(coords, box) {
  const parts = [];
  let part = null;
  for (let i = 0; i < coords.length - 1; i++) {
    const seg = clipSegment(coords[i], coords[i + 1], box);
    if (!seg) {
      if (part) parts.push(part), (part = null);
      continue;
    }
    const [a, b, enters, leaves] = seg;
    if (part && enters) parts.push(part), (part = null);
    if (!part) part = [a];
    part.push(b);
    if (leaves) parts.push(part), (part = null);
  }
  if (part) parts.push(part);
  return parts.filter((p) => p.length > 1);
}

/** Liang–Barsky: the part of a segment inside the box, and whether it was cut at its start or end. */
function clipSegment(p0, p1, [w, s, e, n]) {
  let t0 = 0, t1 = 1;
  const dx = p1[0] - p0[0], dy = p1[1] - p0[1];
  for (const [p, q] of [[-dx, p0[0] - w], [dx, e - p0[0]], [-dy, p0[1] - s], [dy, n - p0[1]]]) {
    if (p === 0) {
      if (q < 0) return null;
      continue;
    }
    const r = q / p;
    if (p < 0) {
      if (r > t1) return null;
      if (r > t0) t0 = r;
    } else {
      if (r < t0) return null;
      if (r < t1) t1 = r;
    }
  }
  return [[p0[0] + t0 * dx, p0[1] + t0 * dy], [p0[0] + t1 * dx, p0[1] + t1 * dy], t0 > 0, t1 < 1];
}

export const round6 = ([lon, lat]) => [Math.round(lon * 1e6) / 1e6, Math.round(lat * 1e6) / 1e6];

/** A box of `half` metres around a point, as [west, south, east, north]. */
export function boxAround([lon, lat], half) {
  const dLat = half / (R * rad), dLon = half / (R * rad * Math.cos(lat * rad));
  return [lon - dLon, lat - dLat, lon + dLon, lat + dLat];
}
