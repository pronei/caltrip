// Generates the Caltrip logo system into src/brand/: four static SVGs and the animated preview card.
//   node scripts/build-logo.mjs          (pnpm --filter @caltrip/ui logo)
// Everything is computed here: ring arcs from trigonometry (never a full-circle arc), the wordmark from
// Inter Black Italic outlines in logo-glyphs.json (wght 900, opsz 32, italic; instanced once from
// @fontsource-variable/inter 5.2.5, OFL), so the files need no font. Inter is the open face in the brief's stack
// ("Helvetica Neue", "Arial Black", "Inter"); the other two cannot be redistributed as outlines. The output is deterministic: run it twice and no byte changes.
// The ring colours nod to the agencies the app connects; no agency's logo or wordmark is drawn.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const out = resolve(here, "../src/brand");
const font = JSON.parse(readFileSync(resolve(here, "logo-glyphs.json"), "utf8"));

// ── Geometry ────────────────────────────────────────────────────────────────────────────────────
const W = 800, H = 450, CY = 225, R = 135, BAND = 34;
const LX = 290, RX = 510; // ring centres, expanded
const DX = 75; // each ring travels this far towards the centre when collapsed (centres end 35 from x=400)
const ROLL = 15; // degrees each ring turns over that travel
const n = (v) => String(Math.round(v * 100) / 100);
const rad = (deg) => (deg * Math.PI) / 180;
const pt = (cx, deg) => [cx + R * Math.cos(rad(deg)), CY + R * Math.sin(rad(deg))];
/** An arc on a ring from angle a0 to a1 (degrees, clockwise from 3 o'clock on screen). `ccw` draws it the other way. */
function arc(cx, a0, a1, ccw = false) {
  const span = ccw ? (((a0 - a1) % 360) + 360) % 360 : (((a1 - a0) % 360) + 360) % 360;
  if (span <= 0 || span >= 359) throw new Error(`degenerate arc ${a0}→${a1}`);
  const [x0, y0] = pt(cx, a0), [x1, y1] = pt(cx, a1);
  return `M${n(x0)} ${n(y0)}A${R} ${R} 0 ${span > 180 ? 1 : 0} ${ccw ? 0 : 1} ${n(x1)} ${n(y1)}`;
}
/** Angle above the centre line at which two rings whose centres sit `half` either side of x=400 cross. */
const cross = (half) => (Math.acos(half / R) * 180) / Math.PI;
const PHI = cross(110); // 35.43°: the rings cross at (400, 146.7) and (400, 303.3)

// ── Wordmark ────────────────────────────────────────────────────────────────────────────────────
const FS = 104, S = FS / font.unitsPerEm, TRACK = -0.04 * font.unitsPerEm; // letter-spacing -0.04em, in font units
const BASE = CY + (font.capHeight / 2) * S; // capitals centred on the rings' centre line
const kern = (a, b) => TRACK + (font.kern[a + b] ?? 0);
function layout(text) {
  let x = 0;
  return [...text].map((ch, i) => {
    const at = x;
    x += font.glyphs[ch].adv + (i < text.length - 1 ? kern(ch, text[i + 1]) : 0);
    return { ch, at };
  });
}
// "Cal" ends and "Trip" starts either side of x=400: the l and the T stand together on the crossing axis.
const word = layout("CalTrip");
const shift = 400 / S - (word[3].at - kern("l", "T") / 2); // the l|T gap straddles 400
const X = Object.fromEntries(word.map((g) => [g.ch, (g.at + shift) * S]));
const C_SHIFT = X.T - (font.glyphs.C.adv + kern("C", "T")) * S - X.C; // how far C slides to stand against T
const MONO = 1.18; // the monogram is set larger than the wordmark
const HALO = 5; // a keyline in the ground colour round each letter, so the rings read as passing behind the word
const glyph = (ch, paint, dx = 0) => `<path ${paint} transform="translate(${n(X[ch] + dx)} ${n(BASE)}) scale(${S.toFixed(5)} -${S.toFixed(5)})" d="${font.glyphs[ch].d}"/>`;
const fillOf = (color) => `fill="${color}"`;
const haloOf = (color) => `fill="${color}" stroke="${color}" stroke-width="${n((2 * HALO) / S)}" stroke-linejoin="round"`;

// ── Colour ──────────────────────────────────────────────────────────────────────────────────────
const INK = { light: { cal: "#111111", trip: "#124578", ground: "#FFFFFF" }, dark: { cal: "#FFFFFF", trip: "#1EA7FD", ground: "#0A1124" } };
// [ring centre, from°, to°, colour at from, colour at to, optional middle stop]. Each segment is its own arc with a gradient along its chord.
// The rings are whole: every degree of both circles is drawn, and the wordmark is set over them.
const SEGMENTS = {
  left: [
    [LX, 180, 360 - PHI, "#E31837", "#B80D23"], // 9 → 12 → upper crossing
    [LX, 360 - PHI, 0, "#B80D23", "#3B3A78"], // down behind the T: scarlet cools through indigo to teal
    [LX, 0, PHI, "#3B3A78", "#007A87"],
    [LX, PHI, 90, "#007A87", "#124E78"], // lower crossing → 6
    [LX, 90, 180, "#0072CE", "#0099D8"], // 6 → 9
  ],
  right: [
    [RX, 180 - PHI, 180, "#FFC72C", "#1B869C", [0.5, "#7DB07A"]], // up behind the l: gold cools through teal to navy
    [RX, 180, 180 + PHI, "#1B869C", "#174A7C"],
    [RX, 180 + PHI, 270, "#174A7C", "#0099D8"], // upper crossing → 12
    [RX, 270, 60, "#00839C", "#006677"], // 12 → 3 → 5
    [RX, 60, 180 - PHI, "#F5A623", "#FFC72C"], // 5 → 6 → lower crossing
  ],
};
const HUB_R = 19; // a little prouder than the band, so a hub reads as a station and not as part of the line
const HUBS = {
  left: [[LX, 180, "#B3122B"], [LX, 270, "#B3122B"], [LX, 90, "#0E6F86"]],
  right: [[RX, 270, "#1AA3DC"], [RX, 0, "#0B6E86"], [RX, 90, "#F28C1E"]],
};
const TRACK_INK = { cyan: "#00B4F0", amber: "#FFB81C", teal: "#0099A8", rose: "#FF8FA0", sky: "#8ADCFF" };

/**
 * @param {{ kind: "logo" | "icon", theme: "light" | "dark", id: string, animated?: boolean }} o
 * `animated` leaves the transforms to the card's stylesheet (classes instead of attributes) and omits the ground.
 */
function svg({ kind, theme, id, animated = false }) {
  const ink = INK[theme];
  const collapsed = kind === "icon";
  const roll = collapsed ? ROLL : 0;
  const phi = collapsed ? cross(110 - DX) : PHI; // where the rings cross in this arrangement
  const defs = [], left = [], right = [];
  const push = (side, s) => (side === "left" ? left : right).push(s);

  for (const side of ["left", "right"]) {
    SEGMENTS[side].forEach(([cx, a0, a1, c0, c1, mid], i) => {
      let stroke = c0;
      if (c0 !== c1) {
        const [x0, y0] = pt(cx, a0), [x1, y1] = pt(cx, a1);
        defs.push(`<linearGradient id="${id}-${side[0]}${i}" gradientUnits="userSpaceOnUse" x1="${n(x0)}" y1="${n(y0)}" x2="${n(x1)}" y2="${n(y1)}"><stop offset="0" stop-color="${c0}"/>${mid ? `<stop offset="${mid[0]}" stop-color="${mid[1]}"/>` : ""}<stop offset="1" stop-color="${c1}"/></linearGradient>`);
        stroke = `url(#${id}-${side[0]}${i})`;
      }
      // A hair of overlap hides the seam between neighbouring segments.
      push(side, `<path d="${arc(cx, a0 - 0.4, a1 + 0.4)}" stroke="${stroke}" stroke-width="${BAND}"/>`);
    });
  }

  // Tracks: thin lines along the middle of the band with small stations. Where a track meets a crossing, its end
  // follows the crossing of this arrangement (the rings turn as they close, so the local angle moves with `roll`).
  const track = (side, d, color) => push(side, `<path class="lg-track" pathLength="1" d="${d}" stroke="${color}" stroke-width="4"/>`);
  const stop = (side, cx, deg, color) => { const [x, y] = pt(cx, deg); push(side, `<circle class="lg-stop" cx="${n(x)}" cy="${n(y)}" r="6.5" fill="${color}"/>`); };
  const upperR = 180 + phi + roll, lowerL = phi - roll, lowerR = 180 - phi + roll;
  if (upperR < 269) track("right", arc(RX, upperR, 270), TRACK_INK.cyan);
  track("right", arc(RX, 270, 0), TRACK_INK.cyan);
  if (upperR < 250) stop("right", RX, (upperR + 270) / 2, TRACK_INK.cyan);
  stop("right", RX, 315, TRACK_INK.cyan);
  track("right", arc(RX, 0, 90), TRACK_INK.amber);
  stop("right", RX, 30, TRACK_INK.amber);
  stop("right", RX, 60, TRACK_INK.amber);
  // The left ring carries its own line: rose over the scarlet arc, sky over the blue one, each running out from the 9 o'clock hub.
  const upperL = 360 - phi - roll;
  track("left", arc(LX, 180, 270), TRACK_INK.rose);
  stop("left", LX, 210, TRACK_INK.rose);
  stop("left", LX, 240, TRACK_INK.rose);
  if (upperL > 271) track("left", arc(LX, 270, upperL), TRACK_INK.rose);
  if (upperL > 290) stop("left", LX, (270 + upperL) / 2, TRACK_INK.rose);
  track("left", arc(LX, 180, 90, true), TRACK_INK.sky);
  stop("left", LX, 150, TRACK_INK.sky);
  stop("left", LX, 120, TRACK_INK.sky);
  track("left", arc(LX, 90, lowerL, true), TRACK_INK.teal);
  stop("left", LX, (90 + lowerL) / 2, TRACK_INK.teal);
  track("right", arc(RX, lowerR, 90, true), TRACK_INK.teal);

  for (const side of ["left", "right"]) for (const [cx, deg, color] of HUBS[side]) {
    const [x, y] = pt(cx, deg);
    push(side, `<circle cx="${n(x)}" cy="${n(y)}" r="${HUB_R}" fill="${color}"/>`);
  }

  if (theme === "dark" || animated) defs.push(`<filter id="${id}-glow" x="-20%" y="-30%" width="140%" height="160%" color-interpolation-filters="sRGB"><feGaussianBlur stdDeviation="6" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>`);

  const ring = (side, body) => {
    const cx = side === "left" ? LX : RX, sign = side === "left" ? 1 : -1, s = side[0];
    const slide = animated ? ` class="lg-ring lg-${s}"` : collapsed ? ` transform="translate(${sign * DX} 0)"` : "";
    const spin = animated ? ` class="lg-spin lg-spin-${s}"` : collapsed ? ` transform="rotate(${sign * ROLL} ${cx} ${CY})"` : "";
    return `<g${slide}><g${spin}>${body.join("")}</g></g>`;
  };
  const rings = `<g${animated ? ' class="lg-rings"' : theme === "dark" ? ` filter="url(#${id}-glow)"` : ""} fill="none">${ring("left", left)}${ring("right", right)}</g>`;

  const cal = animated ? "var(--lg-cal)" : ink.cal, trip = animated ? "var(--lg-trip)" : ink.trip, ground = animated ? "var(--lg-ground)" : ink.ground;
  // Two passes over the same letters: every keyline first, then every fill, so no letter's keyline bites its neighbour.
  const layer = (c, t) => {
    if (animated) return `<g class="lg-c">${glyph("C", c)}</g><g class="lg-al">${glyph("a", c)}${glyph("l", c)}</g>${glyph("T", t)}<g class="lg-rip">${glyph("r", t)}${glyph("i", t)}${glyph("p", t)}</g>`;
    if (collapsed) return `${glyph("C", c, C_SHIFT)}${glyph("T", t)}`;
    return `${[..."Cal"].map((ch) => glyph(ch, c)).join("")}${[..."Trip"].map((ch) => glyph(ch, t)).join("")}`;
  };
  const wordAttr = animated ? ' class="lg-word"' : collapsed ? ` transform="translate(400 ${CY}) scale(${MONO}) translate(-400 -${CY})"` : "";
  const letters = `<g${wordAttr}><g>${layer(haloOf(ground), haloOf(ground))}</g><g>${layer(fillOf(cal), fillOf(trip))}</g></g>`;
  const art = `${rings}${letters}`;
  const head = `xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Caltrip"`;
  if (animated) return `<svg ${head} class="lg" viewBox="0 0 ${W} ${H}"><defs>${defs.join("")}</defs>${art}</svg>`;
  if (kind === "logo") return `<svg ${head} viewBox="0 0 ${W} ${H}" width="${W}" height="${H}"><title>Caltrip</title><defs>${defs.join("")}</defs><rect width="${W}" height="${H}" fill="${ink.ground}"/>${art}</svg>\n`;
  // The icon: the collapsed arrangement, centred and scaled into a rounded square.
  return `<svg ${head} viewBox="0 0 512 512" width="512" height="512"><title>Caltrip</title><defs>${defs.join("")}</defs><rect width="512" height="512" rx="110" fill="${ink.ground}"/><g transform="translate(256 256) scale(1.12) translate(-400 -${CY})">${art}</g></svg>\n`;
}

// ── The card ────────────────────────────────────────────────────────────────────────────────────
const FILES = [
  ["caltrip-logo-light.svg", "logo", "light", "Logo, light"],
  ["caltrip-logo-dark.svg", "logo", "dark", "Logo, dark"],
  ["caltrip-icon-light.svg", "icon", "light", "Icon, light"],
  ["caltrip-icon-dark.svg", "icon", "dark", "Icon, dark"],
];
const card = `<!-- @dsCard group="Brand" height=600 -->
<!-- Generated by packages/ui/scripts/build-logo.mjs. Edit the script, then run pnpm --filter @caltrip/ui logo. -->
<style>
  .lgc { font-family: var(--ct-font-sans, system-ui, sans-serif); color: var(--ct-ink, #1b1b1b); background: var(--ct-canvas, #f6f3ee); padding: 20px; display: grid; gap: 16px; }
  .lgc-stage { border-radius: var(--ct-radius-card, 18px); border: 1px solid var(--ct-hairline, #ddd); background: #FFFFFF; --lg-ground: #FFFFFF; --lg-cal: #111111; --lg-trip: #124578; transition: background-color var(--ct-dur-doors, 220ms) linear; }
  .lgc-stage[data-ground="dark"] { background: #0A1124; --lg-ground: #0A1124; --lg-cal: #FFFFFF; --lg-trip: #1EA7FD; }
  .lgc-stage button { display: block; width: 100%; margin: 0; padding: 0; border: 0; background: none; cursor: pointer; border-radius: inherit; }
  .lgc-stage button:focus-visible, .lgc-bar button:focus-visible, .lgc-tile a:focus-visible { outline: 2px solid var(--ct-link, #0b57d0); outline-offset: 2px; }
  .lg { display: block; width: 100%; max-width: 640px; height: auto; margin: 0 auto; --lg-t: var(--ct-dur-run, 600ms) var(--ct-ease-glide, cubic-bezier(.3, 0, .2, 1)); }
  .lg-ring, .lg-spin, .lg-word, .lg-c { transition: transform var(--lg-t); }
  /* The folding letters are gone before the rings close over them, and return once the rings have cleared. */
  .lg-al, .lg-rip { transition: transform var(--lg-t), opacity var(--ct-dur-stop, 320ms) linear var(--ct-dur-doors, 220ms); }
  [data-state="collapsed"] .lg-al, [data-state="collapsed"] .lg-rip { transition: transform var(--lg-t), opacity var(--ct-dur-roll, 180ms) linear; }
  .lg-track { stroke-dasharray: 1; stroke-dashoffset: 0; transition: stroke-dashoffset var(--lg-t); }
  .lg-stop { transition: opacity var(--lg-t); }
  .lg-spin-l { transform-origin: ${LX}px ${CY}px; } .lg-spin-r { transform-origin: ${RX}px ${CY}px; } .lg-word { transform-origin: 400px ${CY}px; }
  [data-ground="dark"] .lg-rings { filter: url(#lga-glow); }
  [data-state="collapsed"] .lg-l { transform: translateX(${DX}px); } [data-state="collapsed"] .lg-r { transform: translateX(-${DX}px); }
  [data-state="collapsed"] .lg-spin-l { transform: rotate(${ROLL}deg); } [data-state="collapsed"] .lg-spin-r { transform: rotate(-${ROLL}deg); }
  [data-state="collapsed"] .lg-track { stroke-dashoffset: 1; } [data-state="collapsed"] .lg-stop { opacity: 0; }
  [data-state="collapsed"] .lg-word { transform: scale(${MONO}); } [data-state="collapsed"] .lg-c { transform: translateX(${n(C_SHIFT)}px); }
  [data-state="collapsed"] .lg-al { transform: translateX(${n(C_SHIFT / 2)}px); opacity: 0; } [data-state="collapsed"] .lg-rip { transform: translateX(-${n(C_SHIFT / 2)}px); opacity: 0; }
  @media (prefers-reduced-motion: reduce) { .lg-ring, .lg-spin, .lg-word, .lg-c, .lg-al, .lg-rip, .lg-track, .lg-stop { transition-duration: 1ms !important; transition-delay: 0s !important; } }
  .lgc-bar { display: flex; flex-wrap: wrap; gap: 8px; }
  .lgc-bar button, .lgc-tile a { min-height: var(--ct-target, 44px); padding: 0 16px; border-radius: var(--ct-radius-control, 14px); border: 1px solid var(--ct-border, #c9c4bb); background: var(--ct-surface, #fff); color: var(--ct-ink, #1b1b1b); font: 600 14px/1 var(--ct-font-sans, system-ui, sans-serif); cursor: pointer; display: inline-flex; align-items: center; text-decoration: none; }
  .lgc-bar button[aria-pressed="true"] { background: var(--ct-ink, #1b1b1b); color: var(--ct-surface, #fff); border-color: var(--ct-ink, #1b1b1b); }
  .lgc-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; }
  @media (max-width: 720px) { .lgc-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
  .lgc-tile { margin: 0; display: grid; gap: 8px; justify-items: start; }
  .lgc-tile img { display: block; width: 100%; aspect-ratio: 16 / 10; object-fit: contain; border-radius: var(--ct-radius-control, 14px); border: 1px solid var(--ct-hairline, #ddd); background: var(--ct-surface-2, #eee); padding: 10px; box-sizing: border-box; }
  .lgc-tile figcaption { font-size: 13px; line-height: 18px; color: var(--ct-ink-2, #444); }
  .lgc-tile a { font-size: 13px; padding: 0 12px; }
</style>
<div class="lgc">
  <div class="lgc-stage" id="lg-stage" data-state="expanded" data-ground="light">
    <button type="button" id="lg-hit" aria-label="Caltrip logo. Collapse to the CT monogram">${svg({ kind: "logo", theme: "light", id: "lga", animated: true }).replace(' role="img" aria-label="Caltrip"', ' aria-hidden="true"')}</button>
  </div>
  <div class="lgc-bar">
    <button type="button" id="lg-toggle">Collapse</button>
    <button type="button" id="lg-ground" aria-pressed="false">Dark ground</button>
    <button type="button" id="lg-loop" aria-pressed="false">Loop</button>
  </div>
  <div class="lgc-grid">
${FILES.map(([file, , , label]) => `    <figure class="lgc-tile"><img src="../../assets/Logos/${file}" alt="${label}"><figcaption>${label}</figcaption><a href="../../assets/Logos/${file}" download="${file}">Download SVG</a></figure>`).join("\n")}
  </div>
</div>
<script>
  (function () {
    var stage = document.getElementById("lg-stage"), hit = document.getElementById("lg-hit");
    var toggle = document.getElementById("lg-toggle"), ground = document.getElementById("lg-ground"), loop = document.getElementById("lg-loop");
    var timer = 0;
    function set(expanded) {
      stage.dataset.state = expanded ? "expanded" : "collapsed";
      toggle.textContent = expanded ? "Collapse" : "Expand";
      hit.setAttribute("aria-label", expanded ? "Caltrip logo. Collapse to the CT monogram" : "CT monogram. Expand to the Caltrip logo");
    }
    function flip() { set(stage.dataset.state !== "expanded"); }
    hit.addEventListener("click", flip);
    toggle.addEventListener("click", flip);
    ground.addEventListener("click", function () {
      var dark = stage.dataset.ground !== "dark";
      stage.dataset.ground = dark ? "dark" : "light";
      ground.setAttribute("aria-pressed", String(dark));
    });
    loop.addEventListener("click", function () {
      var on = loop.getAttribute("aria-pressed") !== "true";
      loop.setAttribute("aria-pressed", String(on));
      clearInterval(timer);
      if (on) { flip(); timer = setInterval(flip, 1800); }
    });
  })();
</script>
`;

mkdirSync(out, { recursive: true });
for (const [file, kind, theme] of FILES) writeFileSync(resolve(out, file), svg({ kind, theme, id: file.replace(/^caltrip-|\.svg$/g, "").replace("-", "") }));
writeFileSync(resolve(out, "preview.html"), card);
console.log(`logo: wrote ${FILES.length} SVGs and preview.html → ${out}\n  wordmark ${n(X.C)}–${n(X.p + font.glyphs.p.bounds[2] * S)} at ${FS}px, baseline ${n(BASE)}`);
