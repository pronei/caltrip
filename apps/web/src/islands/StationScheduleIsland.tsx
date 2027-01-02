import { Scheduled, type ScheduledLook } from "../stations/Scheduled";

/** The names components/ScheduledStation.astro styles. */
const LOOK: ScheduledLook = { way: "sd-way", label: "sd-label", dot: "sd-dot", rows: "sd-rows", row: "sd-row", words: "sd-words", what: "sd-what", strong: "sd-strong", small: "sd-small" };

/**
 * A station page's next departures, for a system with a published timetable and no live word: what the pane shows.
 * The HTML has no moment to count from, so they come after hydration; `ways` keeps their place meanwhile.
 */
export default function StationScheduleIsland({ url, fares, ways }: { url: string; fares?: string; /** How many lines and directions leave here. */ ways: number }) {
  return (
    <div className="sd-next ct-js-only" style={{ minHeight: 60 + ways * 208 }}>
      <Scheduled url={url} fares={fares} look={LOOK} heading="h3" waiting={<p className="sd-small" role="status">Loading departures…</p>} />
    </div>
  );
}
