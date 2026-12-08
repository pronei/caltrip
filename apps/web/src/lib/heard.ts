/**
 * What the page has heard from the live service about one stream, so a sentence about live data says only what is
 * known (#240): nothing about 511 before it has answered. `lib/live.ts` › `heardFrom` works it out; the words are the
 * caller's. No runtime imports: safe in islands and in plain tests.
 *
 * - `none`: no live service on this page, or the service has no such stream.
 * - `waiting`: the stream is connecting; nothing has come yet.
 * - `unheard`: the stream hasn't answered (3 s gone, or it failed once) and may still: the page knows nothing of the feed.
 * - `answered`: a current view from the service.
 * - `stale`: a view the service or the connection says isn't current.
 * - `old`: a view more than `SET_ASIDE_MINUTES` behind the page's clock, set aside: not drawn as now (#234).
 */
export type Heard = "none" | "waiting" | "unheard" | "answered" | "stale" | "old";

/**
 * A view further behind the page's clock than this is set aside (#234): the map draws the timetable instead, as with no
 * live service, and its header keeps saying how old the last report is. Ten minutes is well past any interval the
 * live service polls at (about 3 minutes with one key) and short of a train covering much of the line.
 */
export const SET_ASIDE_MINUTES = 10;
