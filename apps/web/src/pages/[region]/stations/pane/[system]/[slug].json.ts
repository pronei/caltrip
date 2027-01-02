/** The Stations pane's file for each station of a region under its own address (lib/stationPane.ts), as pages/stations/pane has the root's. */
import type { APIRoute, GetStaticPaths } from "astro";
import { regionPaths, type SiteRegion } from "../../../../../lib/region";
import { regionNetwork } from "../../../../../lib/region-network";
import { paneFile, paneUrl } from "../../../../../lib/stationPane";

export const getStaticPaths: GetStaticPaths = () => regionPaths("stations").flatMap(({ params, props: { region } }) =>
  regionNetwork(region).stations.map((s) => ({ params: { ...params, system: s.system, slug: /([^/]+)\.json$/.exec(paneUrl(s))![1]! }, props: { region, id: s.id } })));

export const GET: APIRoute = ({ props }) => {
  const { region, id } = props as { region: SiteRegion; id: string };
  return new Response(JSON.stringify(paneFile(regionNetwork(region), id, region)), { headers: { "content-type": "application/json" } });
};
