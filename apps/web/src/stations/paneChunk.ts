/** The pane's code, a step away from the page's: an import() carries the names of every file it will need, and the pane's
 * thirty-odd would be 600 bytes of the page's first script. Here they are in this file, fetched with the pane. */
export const stationPane = () => import("./StationPane").then((m) => m.default);
