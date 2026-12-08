// The map chrome that only shows once MapLibre has a camera (the Compass, the ScaleBar, the picked train's badge): the
// island loads it with the controller, after hydration, so it isn't in the map's first script.
export { Compass, ScaleBar } from "@caltrip/ui";
export { Badge } from "./Badge";
// How Caltrain's trains have run lately (the service's history file) and its words: for a train's card and the picked
// card's block, fetched the first time one shows.
export { loadHistory, pacificDate, timeliness, timelinessSaid } from "./history";
