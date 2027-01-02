/**
 * Stations' list, at build time: every system's lines in order, each with its stops in travel order, and every station
 * once, as the list needs them (names, lines and ids only). Called from Astro frontmatter: the page's network it reads
 * never goes into a script; what it returns is the island's prop.
 */
import { SYSTEMS, type SystemId } from "@caltrip/data/network";
import { lineLabel, lineSaid } from "../baymap/lineLabel";
import { byKeyName, swatchColor } from "../baymap/network";
import type { PageNetwork } from "../baymap/server";

/** `stops` index `stations`, in travel order, each once. `ends` is "Richmond to Millbrae"; `color` a CSS colour. */
export type ListLine = { id: string; system: SystemId; label: string; said: string; color: string; ends: string; stops: number[] };
/** `change`: the other systems a rider can change to here. `zone`, `express` and `unserved` (no regular service) are Caltrain's. */
export type ListStation = { id: string; system: SystemId; name: string; href: string; change: SystemId[]; zone?: number; express?: true; unserved?: true };
export type StationsList = { built: string; lines: ListLine[]; stations: ListStation[] };

/** Caltrain's stations have pages; any other system's opens the Lines view at that stop. */
export function stationHref(s: { id: string; system: SystemId }): string {
  return s.system === "caltrain" ? `/stations/${s.id}/` : `/map/lines/?stop=${s.id}`;
}

/** A station's name without what the feed adds after it: "Station", "Caltrain", "BART", "BART/Mezzanine Level", "-No Service to Tiburon". */
export function endName(name: string): string {
  return name.replace(/-No Service to .+$/i, "").replace(/ BART(\/.*)?$/, "").replace(/ Station$/, "").replace(/ Caltrain$/, "");
}

/**
 * The list, from the page's network and the schedule's Caltrain stations in line order. The schedule knows a station
 * the network leaves out because no regular train calls there (Stanford): it takes its place on the line.
 */
export function stationsList(net: PageNetwork, caltrain: readonly { id: string; name: string; zone: number; served: boolean; express?: boolean }[]): StationsList {
  const facts = new Map(caltrain.map((c) => [c.id, c]));
  const known = new Set(net.stations.map((s) => s.id));
  const stations: ListStation[] = [
    ...net.stations.map(({ id, system, name, change }) => ({ id, system, name: endName(name), change })),
    ...caltrain.filter((c) => !known.has(c.id)).map(({ id, name }) => ({ id, system: "caltrain" as const, name, change: [] })),
  ].map((s) => {
    const c = s.system === "caltrain" ? facts.get(s.id) : undefined;
    return { ...s, href: stationHref(s), ...(c && { zone: c.zone }), ...(c?.express && { express: true as const }), ...(c && !c.served && { unserved: true as const }) };
  });
  const index = new Map(stations.map((s, i) => [s.id, i]));
  const scheduled = caltrain.map((c) => index.get(c.id)!);
  const order: readonly SystemId[] = SYSTEMS;
  const lines = [...net.lines]
    .sort((a, b) => order.indexOf(a.system) - order.indexOf(b.system) || byKeyName(a, b))
    .map((l): ListLine => {
      const stops = l.system === "caltrain" && scheduled.length ? scheduled : l.stops;
      const first = stations[stops[0]!]?.name ?? "", last = stations[stops.at(-1)!]?.name ?? "";
      return {
        id: l.id, system: l.system, label: lineLabel(l), said: lineSaid(l), color: l.system === "caltrain" ? "var(--ct-ink)" : swatchColor(l.system, l.color),
        ends: stops.length > 1 && stops[0] === stops.at(-1) ? `From ${first} and back` : `${first} to ${last}`,
        stops: [...new Set(stops)],
      };
    });
  return { built: net.about.built, lines, stations };
}
