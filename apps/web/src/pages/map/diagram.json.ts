// The Lines diagram's model for its lazy part (baymap/lines/live.tsx reads it): the committed layout laid over this
// week's network, built at build time, so the layout file never travels in an island bundle.
import { diagramModel } from "../../baymap/lines/server";

export function GET() {
  return new Response(JSON.stringify(diagramModel()), { headers: { "content-type": "application/json" } });
}
