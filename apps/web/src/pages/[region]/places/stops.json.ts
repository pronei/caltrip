/** The stations place search measures from in a region under its own address (/sac/places/stops.json); its gazetteer is beside it, in public/. */
import type { APIRoute, GetStaticPaths } from "astro";
import { regionPaths, type SiteRegion } from "../../../lib/region";
import { regionStops } from "../../../lib/region-network";

export const getStaticPaths: GetStaticPaths = () => regionPaths("stations").filter(({ props: { region } }) => region.has.search);

export const GET: APIRoute<{ region: SiteRegion }> = ({ props: { region } }) => new Response(JSON.stringify(regionStops(region)), { headers: { "content-type": "application/json" } });
