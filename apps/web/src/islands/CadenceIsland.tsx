import { CadenceStub, type CadenceStubProps } from "../stubs/CadenceStub";
/** Cadence as an island so ticks can move with live departures once the SSE service lands. */
export default function CadenceIsland(props: CadenceStubProps) {
  return <CadenceStub {...props} />;
}
