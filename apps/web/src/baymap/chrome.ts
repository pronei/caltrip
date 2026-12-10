// The map chrome that only shows once MapLibre has a camera (the Compass, the ScaleBar, the picked train's badge): the
// island loads it with the controller, after hydration, so it isn't in the map's first script.
export { Compass, ScaleBar } from "@caltrip/ui";
export { Badge } from "./Badge";
// How Caltrain's trains have run lately (the service's history file) and its words: for a train's card and the picked
// card's block, fetched the first time one shows.
export { loadHistory, pacificDate, timeliness, timelinessSaid } from "./history";
// The train's card, and the timeliness block it shares with the picked card (#205).
export { Timeliness, TrainCard } from "./TrainCard";
// The device's position for "Show where I am": only a click asks for it, so the place-search module it lives in stays
// out of the map's first script (#263).
export { locate } from "../lib/places";
