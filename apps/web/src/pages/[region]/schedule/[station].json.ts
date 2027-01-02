/** The departures file of each station of a region under its own address (/sac/schedule/sacrt-16th-street-station.json): lib/stationSchedule.ts. */
import type { APIRoute, GetStaticPaths } from "astro";
import { regionPaths } from "../../../lib/region";
import { regionSchedules } from "../../../lib/region-network";
import { scheduleSlug } from "../../../lib/stationSchedule";

export const getStaticPaths: GetStaticPaths = () => regionPaths("stations").flatMap(({ params, props: { region } }) =>
  [...regionSchedules(region)].map(([id, file]) => ({ params: { ...params, station: scheduleSlug(id) }, props: { file } })));

export const GET: APIRoute = ({ props }) => new Response(JSON.stringify(props.file), { headers: { "content-type": "application/json" } });
