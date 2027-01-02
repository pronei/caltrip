/**
 * Each region's network for its pages, at build time. Server-only, like baymap/server.ts: it imports whole network files,
 * so only Astro frontmatter and endpoints may import it.
 */
import sac from "@caltrip/data/generated/sac/network.json";
import type { RegionNetwork } from "@caltrip/data/region";
import type { Network } from "@caltrip/data/network";
import { pageNetwork, pageNetworkFrom, type PageNetwork } from "../baymap/server";
import { endName } from "./stationsList";
import type { SiteRegion } from "./region";

/** By region id. The root's is baymap/server.ts's own, from 511's file. */
const FILES: Record<string, RegionNetwork> = { sac: sac as unknown as RegionNetwork };
const made = new Map<string, PageNetwork>();

export function regionNetwork({ id, systems }: SiteRegion): PageNetwork {
  const file = FILES[id];
  if (!file) return pageNetwork();
  if (!made.has(id)) {
    const net = pageNetworkFrom(file as unknown as Network), drawn = new Set(net.lines.map((l) => l.system));
    made.set(id, { ...net, empty: systems.filter((s) => !drawn.has(s)) });
  }
  return made.get(id)!;
}

/** The feeds a region's files were built from: none for the root, whose files name 511's in their own pages. */
export const regionSources = (region: SiteRegion) => FILES[region.id]?.about.sources ?? [];

/** Where each line's trains end, by line id, where the file says so, as Stations words them: "Watt/I-80 to CRC". */
export function lineEnds(region: SiteRegion): Map<string, string> {
  const end = (direction: string) => endName(direction.replace(/^to /, ""));
  return new Map(FILES[region.id]?.systems.flatMap((s) => s.lines.map((l) => [l.id, `${end(l.directions[1])} to ${end(l.directions[0])}`] as const)) ?? []);
}
