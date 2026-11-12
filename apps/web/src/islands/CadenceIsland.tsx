import { Cadence, type CadenceDeparture } from "@caltrip/ui";

type Props = { now: string; timeZone: string; departures: CadenceDeparture[] };
/** Cadence as an island so ticks can move with live departures once the SSE service lands. `now` is ISO. */
export default function CadenceIsland({ now, ...rest }: Props) {
  return <Cadence now={new Date(now)} {...rest} />;
}
