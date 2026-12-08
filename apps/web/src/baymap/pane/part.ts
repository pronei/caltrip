// What the Bay's and the Area's first paint share, handed to the core by both modes (../modes.ts, `pane`): the sheet's
// glance, a picked train's next stop, and the kind tile and TrainMark a train's card (#205) shares with the picked card. One module both modes import, so it is one shared chunk, and the Station
// page, which shows neither, doesn't carry it. The core imports none of ./Glance, ./Picked or ./TrainsNow.
import { TrainMark } from "@caltrip/ui";
import { Glance } from "./Glance";
import { KindTile, nextStopOf } from "./Picked";

export const panePart = { Glance, nextStopOf, KindTile, TrainMark };
export type PanePart = typeof panePart;
