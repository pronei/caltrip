// A station picked on the Lines diagram (WP31, board 2): its card heads the pane, in the sheet under 900px. Its name
// and the systems that stop there, its lines as the kit's Chips (each shows the station on that line in the strip),
// the systems to change to in words, and for a Caltrain station the links to its Area and its platforms. No departure
// time: WP25's card, which would give one, isn't built. Every word is the network file's. It rides in the Lines view's
// lazy part (./live.tsx).
import type { SystemId } from "@caltrip/data/network";
import { Chip, ConnectionMark } from "@caltrip/ui";
import { lineLabel, lineSaid } from "../lineLabel";
import type { LinesKit, LinesLive, Shared } from "./lines";
import { intoList, share, showAndFocus } from "./lines";
import type { DiagramLine, DiagramModel } from "./model";
import type { SystemsOn } from "../systems";
import { drawnFor, lineInWords } from "./strip";
import c from "./Strip.module.css";

/** The card's name: the picked card's place in the pane, for a station. */
export const STATION_LABEL = "The station you picked";

/** The systems in the canvas's order, Caltrain first. */
const ORDER: SystemId[] = ["caltrain", "bart", "vta", "muni", "ferry", "rail"];

const listed = (words: string[]) => (words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`);
/** ../Diagram.tsx › swatchColor. */
export const colorOf = (l: Pick<DiagramLine, "system" | "color">) => (l.system === "caltrain" ? "var(--ct-ink)" : l.color || `var(--ct-system-${l.system})`);

/** A picked station, with the members of its join (one mark under 250 m): what the card says of it. */
export function stationFacts(m: DiagramModel, id: string) {
  const i = m.stations.findIndex((s) => s.id === id);
  if (i < 0) return null;
  const st = m.stations[i]!;
  const members = (st.join !== undefined ? (m.joins[st.join] ?? [i]) : [i]).map((j) => m.stations[j]!).filter(Boolean);
  const systems = ORDER.filter((sys) => members.some((x) => x.system === sys));
  const ids = new Set(members.flatMap((x) => x.lines));
  const lines = m.lines.filter((l) => ids.has(l.id)).sort((a, b) => ORDER.indexOf(a.system) - ORDER.indexOf(b.system));
  const change = ORDER.filter((sys) => !systems.includes(sys) && members.some((x) => x.change.includes(sys)));
  const idx = new Set(members.map((x) => m.stations.indexOf(x)));
  const ends = lines.filter((l) => idx.has(l.stops[0]?.station ?? -1) || idx.has(l.stops.at(-1)?.station ?? -1));
  const caltrain = members.find((x) => x.system === "caltrain")?.id;
  return { station: st, members, systems, lines, change, ends, caltrain };
}

/** "Both lines end here.", "The Red line ends here.", "All three lines end here." */
export function endsSaid(lines: DiagramLine[], ends: DiagramLine[]): string {
  if (!ends.length) return "";
  if (ends.length === lines.length) return lines.length === 1 ? "The line ends here." : lines.length === 2 ? "Both lines end here." : `All ${lines.length} lines end here.`;
  const names = ends.map((l) => lineInWords(l.system, lineLabel(l)).replace(/ line$/, ""));
  return `The ${listed(names)} line${ends.length === 1 ? " ends" : "s end"} here.`;
}

export type StationCardProps = {
  model: DiagramModel;
  live: LinesLive;
  kit: LinesKit;
  shared: Shared;
  /** The systems on and the lines switched off one by one: a line the drawing doesn't show has its chip disabled. */
  systems?: SystemsOn;
  off?: ReadonlySet<string>;
};

/** The strip's row for a station: the member of its join (one mark) that `line` stops at, or the station itself. */
export const rowOf = (members: readonly { id: string; lines: string[] }[], fallback: string, line?: string) =>
  document.querySelector<HTMLElement>(
    (line ? members.filter((x) => x.lines.includes(line)) : members).map((x) => `#map-pane [data-strip] [data-stop-row="${CSS.escape(x.id)}"]`).join(", ") ||
      `#map-pane [data-strip] [data-stop-row="${CSS.escape(fallback)}"]`,
  );

export function StationCard({ model, live, kit, systems: on, off }: StationCardProps) {
  if (!live.stop) return null;
  const f = stationFacts(model, live.stop);
  const drawn = on ? drawnFor(model, on, off) : null;
  /**
   * Its close mark: focus to the stop's row in the strip (any member's of its join), or to the strip's heading, with
   * the Line tab shown first if On the map was (`showAndFocus`).
   */
  const letGo = () => {
    const pane = document.getElementById("map-pane");
    const row = rowOf(f?.members ?? [], live.stop ?? "") ?? pane?.querySelector<HTMLElement>("[data-after-pick]");
    live.onStop(null);
    showAndFocus(row);
  };
  // The close mark in the card's top corner (the owner's review, 2026-12-15), in place of "Let it go": the Bay mode's.
  const close = (name: string) => <kit.CloseMark name={`Close ${name} card`} onClose={letGo} />;
  if (!f) {
    return (
      <section className={c.card} aria-label={STATION_LABEL} tabIndex={-1}>
        <p className={`${c.cardSub} ${c.cardGone}`}>That station isn’t on the diagram this week.</p>
        {close("this station’s")}
      </section>
    );
  }
  const { station, systems, lines, change, ends, caltrain } = f;
  const names = systems.map((s) => live.words.systemName[s]);
  const note = [change.length ? `${kit.changeFor(change)}.` : "", endsSaid(lines, ends)].filter(Boolean).join(" ");
  return (
    <section className={c.card} aria-label={STATION_LABEL} tabIndex={-1} data-station-card={station.id}>
      <div className={c.cardHead}>
        <span className={c.cardMark} aria-hidden="true"><ConnectionMark systems={change} size={24} /></span>
        <h3 className={`${c.cardTitle} ct-text-heading`}>{station.name}</h3>
      </div>
      {close(`${station.name}’s`)}
      <p className={c.cardSub}>{listed(names)} stop{names.length === 1 ? "s" : ""} here.</p>
      <h4 className={`${c.cardLabel} ct-text-label`} id="lines-card-lines">Lines</h4>
      <div className={c.chips} role="group" aria-labelledby="lines-card-lines">
        {lines.map((l) => {
          // A line the drawing doesn't show is still one of the station's, but the strip can't show it: disabled.
          const lineOff = Boolean(drawn && !drawn.has(l.id));
          const name = `Show ${station.name} on ${l.system === "caltrain" ? "Caltrain" : `the ${lineSaid(l)}`}`;
          return (
            <Chip
              key={l.id}
              label={lineLabel(l)}
              name={lineOff ? `${name} (switched off)` : name}
              color={colorOf(l)}
              disabled={lineOff}
              onPress={() => {
                share({ line: l.id, tab: "line" });
                // On that line the row is its join's member there (BART's Millbrae on the Red line, not Caltrain's).
                requestAnimationFrame(() => {
                  const row = rowOf(f.members, station.id, l.id);
                  if (row) intoList(row);
                });
              }}
            />
          );
        })}
      </div>
      {note ? <p className={c.cardNote}>{note}</p> : null}
      {caltrain ? (
        <div className={c.cardActions}>
          <a className={c.action} href={`/map/${caltrain}/`}>{station.name}’s area</a>
          <a className={c.action} href={`/map/${caltrain}/platforms/`}>Platforms<span className="ct-sr"> at {station.name}</span></a>
        </div>
      ) : null}
    </section>
  );
}
