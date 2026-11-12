/**
 * One static file per origin station (/schedule/san-francisco.json): its trains with their onward stops, grouped by
 * service day, the fares from it and the feed version (D3, #62). Islands fetch the origin's file when the rider picks
 * a pair the page didn't render, and filter by destination with @caltrip/data's pair queries.
 */
import type { APIRoute, GetStaticPaths } from "astro";
import { originFile } from "@caltrip/data";
import { caltrain, caltrainData } from "@caltrip/data/caltrain";

export const getStaticPaths: GetStaticPaths = () => caltrain.stations.map((s) => ({ params: { station: s.id } }));

export const GET: APIRoute = ({ params }) =>
  new Response(JSON.stringify(originFile(caltrainData, params.station!)), { headers: { "content-type": "application/json" } });
