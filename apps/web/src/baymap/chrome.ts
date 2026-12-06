// The map chrome that only shows once MapLibre has a camera (the Compass, the ScaleBar, the picked train's badge): the
// island loads it with the controller, after hydration, so it isn't in the map's first script.
export { Compass, ScaleBar } from "@caltrip/ui";
export { Badge } from "./Badge";
