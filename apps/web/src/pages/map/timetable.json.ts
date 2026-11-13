// The live map's timetable: one static file every map page fetches after hydration, so the schedule never
// travels in an island bundle (apps/web/src/map/timetable.ts reads it).
import { timetablePayload } from "../../map/server";

export function GET() {
  return new Response(JSON.stringify(timetablePayload()), { headers: { "content-type": "application/json" } });
}
