// The network for the new map's lazy chunk (baymap/network.ts reads it): every system's lines and stations without
// the feed's ids, so the network JSON never travels in an island bundle.
import { pageNetwork } from "../../baymap/server";

export function GET() {
  return new Response(JSON.stringify(pageNetwork()), { headers: { "content-type": "application/json" } });
}
