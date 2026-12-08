// What the Bay's and the Area's first paint share, handed to the core by both modes (../modes.ts, `pane`): the sheet's
// glance and a picked train's next stop. One module both modes import, so it is one shared chunk, and the Station
// page, which shows neither, doesn't carry it. The core imports none of ./Glance, ./Picked or ./TrainsNow.
import { Glance } from "./Glance";
import { nextStopOf } from "./Picked";

export const panePart = { Glance, nextStopOf };
export type PanePart = typeof panePart;
