/**
 * The timetable this build was made from: its version, when it was fetched and the last day it covers. A build-time
 * constant (`define` in astro.config.mjs reads it from packages/data's generated schedule), so an island can say it
 * without the schedule.
 */
declare const __TIMETABLE_FEED__: { version: string; fetchedAt: string; end: string };
export const TIMETABLE_FEED = __TIMETABLE_FEED__;
