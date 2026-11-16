// WP7 Task 10: pages depart and arrive; the chip and the station name carry across (the time does not: its value differs
// between the tapped row and the Ride page). Names are written only on
// destinations (static) and by the click script (sources); two elements with one name would cancel the whole transition.
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { getContainerRenderer } from "@astrojs/preact/container-renderer";
import { loadRenderers } from "astro:container";
import { JSDOM } from "jsdom";
import { beforeAll, describe, expect, it } from "vitest";
import RidePage, { getStaticPaths as ridePaths } from "../src/pages/ride/[train].astro";
import StationPage, { getStaticPaths as stationPaths } from "../src/pages/stations/[id].astro";
import StationsPage from "../src/pages/stations/index.astro";
import HomePage from "../src/pages/index.astro";
import PlanPage from "../src/pages/plan.astro";

let container: AstroContainer;
beforeAll(async () => {
  container = await AstroContainer.create({ renderers: await loadRenderers([getContainerRenderer()]) });
});

const named = (html: string) => {
  const doc = new JSDOM(html).window.document;
  const out: Record<string, number> = {};
  for (const el of doc.querySelectorAll<HTMLElement>("[style*='view-transition-name']")) {
    const n = el.style.getPropertyValue("view-transition-name");
    out[n] = (out[n] ?? 0) + 1;
  }
  return out;
};
const ride = () => { const { params, props } = ridePaths()[0]; return container.renderToString(RidePage, { params, props }); };
const station = () => { const { params, props } = stationPaths()[0]; return container.renderToString(StationPage, { params, props }); };
const script = (html: string) => {
  const found = [...html.matchAll(/<script>(\/\*vt\*\/[\s\S]*?)<\/script>/g)].map((m) => m[1]);
  expect(found).toHaveLength(1);
  return found[0];
};

describe("static names, on destinations only", () => {
  it("a Ride page has one chip and no time", async () => {
    const n = named(await ride());
    expect(n.chip).toBe(1);
    expect(n.time).toBeUndefined();
  });
  it("a station page has one station", async () => {
    expect((named(await station())).station).toBe(1);
  });
  it("no source marks a time to carry", async () => {
    for (const html of [await ride(), await station(), await container.renderToString(HomePage), await container.renderToString(PlanPage)]) {
      expect(html).not.toContain('data-vt="time"');
    }
  });
  it("no page names two elements alike", async () => {
    for (const html of [await ride(), await station(), await container.renderToString(StationsPage), await container.renderToString(HomePage), await container.renderToString(PlanPage)]) {
      for (const [name, count] of Object.entries(named(html))) expect(count, name).toBe(1);
    }
  });
});

describe("the click script", () => {
  it("is one inline script, under 320 bytes", async () => {
    expect(Buffer.byteLength(script(await ride()))).toBeLessThanOrEqual(320);
  });

  const run = async (body: string, click: string) => {
    const dom = new JSDOM(`<body>${body}</body>`, { runScripts: "outside-only" });
    dom.window.eval(script(await ride()));
    const doc = dom.window.document;
    doc.addEventListener("click", (e) => e.preventDefault());
    doc.querySelector<HTMLElement>(click)!.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true, cancelable: true }));
    return (sel: string) => doc.querySelector<HTMLElement>(sel)!.style.viewTransitionName;
  };

  it("names every part in the tapped row and clears the static chip", async () => {
    const at = await run(
      `<div id="hero" data-vt="chip" style="view-transition-name: chip"></div>
       <ul><li><a href="/ride/1" id="l1"><b id="c1" data-vt="chip"></b><i id="t1" data-vt="station"></i></a></li>
       <li><a href="/ride/2"><b id="c2" data-vt="chip"></b></a></li></ul>`, "#t1");
    expect(at("#hero")).toBe("");
    expect(at("#c1")).toBe("chip");
    expect(at("#t1")).toBe("station");
    expect(at("#c2")).toBe("");
  });

  it("uses the nearest data-vt-scope instead of the link", async () => {
    const at = await run(
      `<ol><li data-vt-scope><b id="c1" data-vt="chip"></b><a href="/ride/1" id="go">Ride</a></li>
       <li data-vt-scope><b id="c2" data-vt="chip"></b><a href="/ride/2">Ride</a></li></ol>`, "#go");
    expect(at("#c1")).toBe("chip");
    expect(at("#c2")).toBe("");
  });

  it("on a station page, naming a linked station clears the heading's static name", async () => {
    const at = await run(
      `<h1 id="h" data-vt="station" style="view-transition-name: station">A</h1>
       <a href="/stations/b" id="b"><span id="s1" data-vt="station">B</span></a><a href="/stations/c"><span id="s2" data-vt="station">C</span></a>`, "#s1");
    expect(at("#h")).toBe("");
    expect(at("#s1")).toBe("station");
    expect(at("#s2")).toBe("");
  });

  it("does nothing for a click outside a link", async () => {
    const at = await run(`<h1 id="h" data-vt="station" style="view-transition-name: station">A</h1><button id="x">x</button>`, "#x");
    expect(at("#h")).toBe("station");
  });
});
