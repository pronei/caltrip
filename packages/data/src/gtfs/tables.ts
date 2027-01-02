/** Reading GTFS tables, whatever the agency: CSV text to rows, and the small conversions every reader of them shares. */

export type GtfsFiles = Record<string, string | undefined>;

/** RFC 4180 CSV with a header row → objects. Handles quotes, escaped quotes, CRLF and a BOM. */
export function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const src = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"') {
        if (src[i + 1] === '"') { field += '"'; i++; } else quoted = false;
      } else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++;
      row.push(field); field = "";
      if (row.length > 1 || row[0] !== "") rows.push(row);
      row = [];
    } else field += c;
  }
  if (field !== "" || row.length) { row.push(field); rows.push(row); }
  const [header, ...body] = rows;
  if (!header) return [];
  const keys = header.map((h) => h.trim());
  return body.map((r) => Object.fromEntries(keys.map((k, i) => [k, (r[i] ?? "").trim()])));
}

export function slug(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

/** "6:05:00" or "24:38:00" → "06:05" / "24:38". */
export function gtfsTime(t: string): string {
  const [h = "0", m = "0"] = t.split(":");
  return `${h.padStart(2, "0")}:${m.padStart(2, "0")}`;
}

/** A file's rows; the feed can't be read without it. */
export function required(files: GtfsFiles, name: string): Record<string, string>[] {
  const text = files[name];
  if (text === undefined) throw new Error(`GTFS feed is missing ${name}`);
  return parseCsv(text);
}

/** A file's rows, or none when the feed leaves it out. */
export function optional(files: GtfsFiles, name: string): Record<string, string>[] {
  const text = files[name];
  return text === undefined ? [] : parseCsv(text);
}

/** Ramer–Douglas–Peucker on [lon, lat] in a local equirectangular frame; `tolerance` in metres. */
export function simplify(points: [number, number][], tolerance: number): [number, number][] {
  if (points.length < 3) return points;
  const lat0 = (points[0]![1] * Math.PI) / 180;
  const kx = 111_320 * Math.cos(lat0);
  const ky = 110_540;
  const keep = new Uint8Array(points.length);
  keep[0] = keep[points.length - 1] = 1;
  const stack: [number, number][] = [[0, points.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    const [ax, ay] = [points[a]![0] * kx, points[a]![1] * ky];
    const [bx, by] = [points[b]![0] * kx, points[b]![1] * ky];
    const dx = bx - ax, dy = by - ay;
    const len2 = dx * dx + dy * dy;
    let worst = -1, worstD = 0;
    for (let i = a + 1; i < b; i++) {
      const px = points[i]![0] * kx - ax, py = points[i]![1] * ky - ay;
      const t = len2 ? Math.max(0, Math.min(1, (px * dx + py * dy) / len2)) : 0;
      const d = Math.hypot(px - t * dx, py - t * dy);
      if (d > worstD) { worstD = d; worst = i; }
    }
    if (worst > 0 && worstD > tolerance) {
      keep[worst] = 1;
      stack.push([a, worst], [worst, b]);
    }
  }
  return points.filter((_, i) => keep[i]);
}

export const round = (n: number, d: number) => Math.round(n * 10 ** d) / 10 ** d;

/** The same record with its keys in order, numbers in them by value. */
export const sortedKeys = <T>(o: Record<string, T>) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => a.localeCompare(b, "en", { numeric: true })));
