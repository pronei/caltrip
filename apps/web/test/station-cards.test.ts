// A station page's connection cards and its board's words before script, for every station.
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { getContainerRenderer } from "@astrojs/preact/container-renderer";
import { loadRenderers } from "astro:container";
import { beforeAll, describe, expect, it } from "vitest";
import StationPage, { getStaticPaths } from "../src/pages/stations/[id].astro";

let container: AstroContainer;
beforeAll(async () => {
  container = await AstroContainer.create({ renderers: await loadRenderers([getContainerRenderer()]) });
});
const page = (id: string) => container.renderToString(StationPage, { params: { id }, props: getStaticPaths().find((p) => p.params.id === id)!.props });
const names = (html: string) => [...html.matchAll(/class="conn-name"[^>]*>([^<]*)</g)].map((m) => m[1]);

describe("a station's connections", () => {
  it.each(getStaticPaths().map((p) => p.params.id))("%s: no two cards share a name", async (id) => {
    const n = names(await page(id));
    expect(new Set(n).size, n.join(", ")).toBe(n.length);
  });
  it("San Mateo's two SamTrans cards are its daily routes and its weekday-only one", async () => {
    expect(names(await page("san-mateo"))).toEqual(["SamTrans buses", "SamTrans buses, weekdays only"]);
  });
});

it("Stanford says it has no regular service, not that its trains are more than 90 minutes away", async () => {
  const html = await page("stanford");
  expect(html).toContain("No trains stop at Stanford in the published timetable. Palo Alto is");
  expect(html).not.toContain("in the next 90 minutes");
});
