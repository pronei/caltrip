/** One small file for each station of the six systems, for the pane Stations opens it in (lib/stationPane.ts). */
import type { APIRoute, GetStaticPaths } from "astro";
import { pageNetwork } from "../../../../baymap/server";
import { STATIONS } from "../../../../lib/schedule";
import { paneFile, paneUrl } from "../../../../lib/stationPane";

export const getStaticPaths: GetStaticPaths = () => {
  // Stanford is only in the schedule: no regular train calls there, so the network leaves it out.
  const all = new Map([...STATIONS.map((s) => ({ id: s.id, system: "caltrain" as const })), ...pageNetwork().stations].map((s) => [s.id, s]));
  return [...all.values()].map((s) => ({ params: { system: s.system, slug: /([^/]+)\.json$/.exec(paneUrl(s))![1]! }, props: { id: s.id } }));
};

export const GET: APIRoute = ({ props }) => new Response(JSON.stringify(paneFile(pageNetwork(), props.id as string)), { headers: { "content-type": "application/json" } });
