// #33: every station page shows the fare zone the GTFS publishes. The reference is the feed itself
// (generated/caltrain.json, from 511's stops.txt), read raw rather than through the schedule queries.
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { getContainerRenderer } from "@astrojs/preact/container-renderer";
import { loadRenderers } from "astro:container";
import gtfs from "@caltrip/data/generated/caltrain.json" with { type: "json" };
import { beforeAll, describe, expect, it } from "vitest";
import StationPage, { getStaticPaths } from "../src/pages/stations/[id].astro";

const feed = (gtfs as { stations: { id: string; name: string; zone: number }[] }).stations;
let container: AstroContainer;

beforeAll(async () => {
  container = await AstroContainer.create({ renderers: await loadRenderers([getContainerRenderer()]) });
});

describe("station page zones (#33)", () => {
  const paths = getStaticPaths();

  it("builds a page for each of the feed's 31 stations", () => {
    expect(feed).toHaveLength(31);
    expect(paths.map((p) => p.params.id).sort()).toEqual(feed.map((s) => s.id).sort());
  });

  it.each(feed)("$name shows zone $zone", async ({ id, zone }) => {
    const { props } = paths.find((p) => p.params.id === id)!;
    const html = await container.renderToString(StationPage, { params: { id }, props });
    expect(html.match(/class="zone"[^>]*>Zone (\d)</)?.[1]).toBe(String(zone));
  });
});
