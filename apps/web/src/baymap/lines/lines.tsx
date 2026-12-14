// The Lines mode (WP30): the diagram's region, its three sizes and the two zoom buttons that step them. /map/lines/
// ships it in its first script (islands/BayMapLines.tsx); the other map pages load it after hydration (../modes.ts).
// The drawing is not in this module's tree: on /map/lines/ it is the page's HTML (BayMapPage.astro renders ./Diagram
// on the server and the island hands it here as `children`), so the layout and the drawing code are in no first
// script. ./live.tsx, the lazy part, fetches the model (/map/diagram.json) and draws it again once what is drawn
// differs from the page's (the systems switched on are not the usual four), or where the page has no drawing of its
// own (Lines reached from Bay, Area or Station).
// Size: this module imports nothing at run time from the core's modules (the island, ../systems, ../BayMap.module.css,
// ../../map/format, the kit's motion values), and ./live.tsx's drawing imports none either. A module the core shares
// with a mode is cut out of the core's chunks into one of its own, and each such cut cost every map page's first script
// some 150 B of gzip: the island hands in what it knows (`usual`), the step's timing is read from the tokens' CSS, and
// the zoom column restates the map's few rules (./lines.module.css).
import { Skeleton } from "@caltrip/ui";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import type { LinesMode } from "../modes";
import type { SystemsOn } from "../systems";
import type { DiagramModel } from "./model";
import l from "./lines.module.css";

type Live = typeof import("./live");

/** ./model.ts's sizes and their scales, restated: importing them would share the model into the first script (lines.test.tsx holds them equal). */
export const SIZES = ["network", "lines", "stops"] as const;
export type Size = (typeof SIZES)[number];
export const SCALE: Record<Size, number> = { network: 0.5, lines: 1, stops: 2 };
const SIZE_NAME: Record<Size, string> = { network: "Whole network", lines: "Lines", stops: "Every stop" };

/** The region's name, until WP31 lists every train and station after it. */
export const REGION_NAME = "Diagram of Bay Area rail lines and ferries. It scrolls. Every line is also listed after it, stop by stop.";
/** Why a step at either end does nothing (board 29, What a screen reader hears). */
export const END_SAID = { 1: "This is every stop. There is no larger size.", [-1]: "This is the whole network. There is no smaller size." } as const;
/** The polite line after a step: "Lines, size 2 of 3." */
export const sizeSaid = (size: Size) => `${SIZE_NAME[size]}, size ${SIZES.indexOf(size) + 1} of ${SIZES.length}.`;
/** The station the diagram opens at, on a desktop and a phone: San Francisco, at the top of the region. */
const OPEN_AT = "san-francisco";
/** Where the opening station's mark sits below the region's top: clear of the header (72) with room for its name. */
const OPEN_TOP = 120;

/**
 * A CSS time in ms: "180ms" and ".18s" (the build minifies the tokens to seconds) are both 180; a bare number is ms;
 * `fallback` where there is none.
 */
export function cssMs(v: string, fallback: number): number {
  const t = v.trim(), n = parseFloat(t);
  return Number.isFinite(n) ? (/[^m]s$/.test(t) ? n * 1000 : n) : fallback;
}
/** A motion token's length in ms as the page's CSS has it (`--ct-dur-roll`), or `fallback` where it has none. */
const tokenMs = (el: Element, name: string, fallback: number) => cssMs(getComputedStyle(el).getPropertyValue(name), fallback);

/** The Bay pane's glance title and its failure line (pane/labels › BAY_TITLE, sheets › TIMETABLE_FAILED), restated: lines.test.tsx holds them equal. */
export const GLANCE_TITLE = "Trains on the Bay now";
export const GLANCE_FAILED = "The timetable couldn’t load here";

/**
 * The phone's glance on Lines until the Bay mode arrives (the island renders it in the sheet's glance): the Bay's title
 * and what its header says before the timetable, in pane/Glance's box, so the peek is a glance from the first paint
 * and nothing in it moves when the mode arrives. The glance is a button, so nothing in it is a link: where the head
 * offers the timetable's link, this says only what is missing (as pane/Glance does).
 */
export function LinesGlance(p: { clock: number | null; failed: boolean }) {
  return (
    <span className={l.glance}>
      <span>{GLANCE_TITLE}</span>{" "}
      <span>
        {p.clock !== null ? " " : p.failed ? GLANCE_FAILED : (
          <>
            <span className="ct-js-only">Loading the timetable…</span>
            <span className="ct-nojs-only">Train positions need script</span>
          </>
        )}
      </span>
    </span>
  );
}

export type LinesViewProps = {
  /** The page's own drawing, at the Lines size: /map/lines/'s server render. Absent on the other map pages. */
  children?: ReactNode;
  /** /map/diagram.json: the model ./live.tsx draws from. */
  diagramUrl: string;
  /** The systems switched on (../systems.ts): the drawing shows each one's lines and nothing of the others'. */
  systems: SystemsOn;
  /**
   * The lines of them switched off one by one (../lineSwitch.ts › Drawn, WP32): each loses its stroke, its name and the
   * stops only it serves, at once, and its bundle closes up.
   */
  off?: ReadonlySet<string>;
  /** They are the usual four with every line on (../systems.ts › isUsual), which the page's own drawing shows. */
  usual: boolean;
  reduced: boolean;
  /** A click on a link in the drawing (a Caltrain stop's, to its Area): the island moves the map in place, as the pane's links do. */
  onLink?(e: MouseEvent): void;
};

/** The step under way: the point it is about, in the drawing's user units and on screen, and the size it leaves. */
type Step = { u: number; v: number; px: number; py: number; from: Size };

export function LinesView(p: LinesViewProps) {
  const [size, setSize] = useState<Size>("lines");
  const sizeRef = useRef(size);
  sizeRef.current = size;
  const [said, setSaidState] = useState({ text: "", n: 0 });
  const say = useCallback((text: string) => setSaidState((was) => ({ text, n: was.n + 1 })), []);
  const [live, setLive] = useState<{ part: Live; model: DiagramModel } | null>(null);
  const [failed, setFailed] = useState(false);
  const regionEl = useRef<HTMLDivElement>(null);
  const stepRef = useRef<Step | null>(null);
  const busyRef = useRef(false);
  const queuedRef = useRef<1 | -1 | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const openedRef = useRef(false);
  const reducedRef = useRef(p.reduced);
  reducedRef.current = p.reduced;

  // The live drawing, once the page's own can't be the one shown: no drawing in the page, or other systems on.
  const want = !p.children || !p.usual;
  useEffect(() => {
    if (!want || live || failed) return;
    let gone = false;
    import("./live")
      .then((part) => part.loadDiagram(p.diagramUrl).then((model) => !gone && setLive({ part, model })))
      .catch((err) => {
        console.warn("The Lines diagram could not load:", err);
        if (!gone) setFailed(true);
      });
    return () => {
      gone = true;
    };
  }, [want, live, failed, p.diagramUrl]);

  const root = () => regionEl.current?.querySelector<HTMLElement>("[data-diagram]") ?? null;

  /**
   * One size larger (1) or smaller (-1), about a point on screen (a gesture's) or the region's middle. Names that leave
   * Depart first; then the size changes in a Glide that keeps the point where it was; then names that appear Arrive.
   * Under reduced motion the size swaps at once about the same point. A step asked for while one runs follows it.
   */
  const step = useCallback((dir: 1 | -1, at?: { x: number; y: number }) => {
    const region = regionEl.current;
    if (!region) return;
    if (busyRef.current) {
      queuedRef.current = dir;
      return;
    }
    const from = sizeRef.current;
    const to = SIZES[SIZES.indexOf(from) + dir];
    if (!to) return say(END_SAID[dir]);
    const el = root();
    if (el) {
      const r = region.getBoundingClientRect(), b = el.getBoundingClientRect();
      const px = at?.x ?? r.left + region.clientWidth / 2, py = at?.y ?? r.top + region.clientHeight / 2;
      stepRef.current = { u: (px - b.left) / SCALE[from], v: (py - b.top) / SCALE[from], px, py, from };
    }
    if (reducedRef.current || !el) return setSize(to);
    busyRef.current = true;
    region.dataset.hold = to;
    timerRef.current = setTimeout(() => setSize(to), tokenMs(region, "--ct-dur-roll", 180));
  }, [say]);

  // The size reaches the drawing (the page's own takes it as an attribute; the live one as a prop), and the point the
  // step was about is put back where it was on screen; then the Glide from the old size, and the names that appear.
  useLayoutEffect(() => {
    const region = regionEl.current, el = root();
    if (!region || !el) return;
    el.setAttribute("data-size", size);
    if (!openedRef.current) {
      openedRef.current = true;
      const mark = el.querySelector(`[data-station="${OPEN_AT}"] path`) ?? el.querySelector(`[data-station="${OPEN_AT}"]`);
      if (mark) {
        const r = region.getBoundingClientRect(), m = mark.getBoundingClientRect();
        region.scrollLeft += m.left + m.width / 2 - (r.left + region.clientWidth / 2);
        region.scrollTop += m.top + m.height / 2 - (r.top + OPEN_TOP);
      }
    }
    const st = stepRef.current;
    if (!st || st.from === size) return;
    stepRef.current = null;
    const k = SCALE[size], b = el.getBoundingClientRect();
    region.scrollLeft += b.left + st.u * k - st.px;
    region.scrollTop += b.top + st.v * k - st.py;
    say(sizeSaid(size));
    let over = false;
    const done = () => {
      if (over) return;
      over = true;
      clearTimeout(timerRef.current);
      delete region.dataset.hold;
      delete region.dataset.glide;
      el.style.transform = el.style.transformOrigin = "";
      busyRef.current = false;
      const q = queuedRef.current;
      queuedRef.current = null;
      if (q) step(q);
    };
    if (reducedRef.current) return done();
    // The names the old size didn't show are held back until the Glide lands. The drawing starts at the old size's
    // scale about the step's point and Glides to its own (./lines.module.css has the transition and its twin).
    region.dataset.hold = st.from;
    el.style.transformOrigin = `${st.u * k}px ${st.v * k}px`;
    el.style.transform = `scale(${SCALE[st.from] / k})`;
    void el.getBoundingClientRect();
    region.dataset.glide = "";
    el.style.transform = "";
    timerRef.current = setTimeout(done, tokenMs(region, "--ct-dur-stop", 320));
  }, [size, live, say, step]);

  // Script runs: the strip (WP31) is the keyboard's way to every mark, so a Caltrain stop's link leaves the tab order.
  // Again whenever the drawing may have been made anew: a size, the live drawing arriving, a system switched (the live
  // drawing re-creates the marks of a system switched off and on).
  useLayoutEffect(() => {
    for (const a of regionEl.current?.querySelectorAll("a[data-station]") ?? []) a.setAttribute("tabindex", "-1");
  }, [size, live, p.systems, p.off, p.usual]);

  useEffect(() => () => clearTimeout(timerRef.current), []);

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const dir = e.key === "+" || e.key === "=" ? 1 : e.key === "-" || e.key === "_" ? -1 : 0;
    if (!dir) return;
    e.preventDefault();
    step(dir);
  };

  const zoom = (dir: 1 | -1, name: string, d: string) => {
    const end = !SIZES[SIZES.indexOf(size) + dir], why = `lines-end-${dir > 0 ? "in" : "out"}`;
    return (
      <span className={l.step}>
        <button type="button" className={l.control} aria-label={name} aria-disabled={end || undefined} aria-describedby={end ? why : undefined} onClick={() => step(dir)}>
          <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d={d} /></svg>
        </button>
        {/* The reason: the button's description, shown beside it while it is hovered or has keyboard focus. */}
        {end ? <span id={why} className={`ct-sr ${l.why}`}>{END_SAID[dir]}</span> : null}
      </span>
    );
  };

  return (
    <>
      <div ref={regionEl} className={l.region} role="region" tabIndex={0} aria-label={REGION_NAME} data-lines-region="" onKeyDown={onKey} onClickCapture={p.onLink}>
        <div className={l.stage}>
          {live ? <live.part.LiveDiagram model={live.model} systems={p.systems} off={p.off} size={size} reduced={p.reduced} />
            : p.children ?? (failed
              ? <p className={l.failed} role="status">The diagram couldn't load here. <a href="/map/lines/" data-load="">Open Lines</a></p>
              : <div className={l.waiting}><Skeleton variant="row" count={3} /></div>)}
        </div>
      </div>
      {/* The size steps need script; without it the diagram stays at the Lines size and the buttons aren't drawn. */}
      <nav className={`${l.column} ct-js-only`} aria-label="Diagram size">
        {zoom(1, "Zoom in", "M12 5v14M5 12h14")}
        {zoom(-1, "Zoom out", "M5 12h14")}
      </nav>
      <p className="ct-sr" role="status" data-size-said=""><span key={said.n}>{said.text}</span></p>
    </>
  );
}

/** The Lines mode, as the island takes it (../modes.ts). */
export const lines: LinesMode = { LinesView, LinesGlance };
