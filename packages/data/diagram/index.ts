/**
 * The hand-kept schematic layout of the Bay Area rail and ferry network (WP30, docs/data/network.md › Diagram).
 * Server-only: never import this module or layout.json into an island bundle.
 */
import raw from "./layout.json";

export type Cell = [col: number, row: number];
export type NameSide = "N" | "NE" | "E" | "SE" | "S" | "SW" | "W" | "NW";

export interface Layout {
  version: 1;
  grid: { cols: number; rows: number };
  /**
   * Every station a line stops at, by the network file's id (285 this week). `wrap`, where set, is the most characters
   * a line of the written name holds (16 otherwise), for a name kept off a tie.
   */
  stations: Record<string, { at: Cell; name: NameSide; wrap?: number }>;
  /** Stations left out, each with its reason: exactly those no line stops at (12 Muni stops). */
  omitted: Record<string, string>;
  /** One mark across systems (under 250 m); `name` is the member whose name is written, once. */
  joins: { stations: string[]; name: string }[];
  /** Two marks and a hollow link (further apart). */
  ties: { stations: [string, string]; via?: Cell[] }[];
  /** Each line by the network file's id: every stop id in the network file's order, with bend cells between. */
  lines: Record<string, { path: (string | Cell)[]; labels?: Cell[] }>;
  /** A run several lines share: all of `lines` run all of `path`; `lines` is their order across it, left to right looking along `path`. */
  bundles: { path: Cell[]; lines: string[]; label?: Cell }[];
  /** The Bay: closed rings of cells. */
  water: Cell[][];
}

export const layout: Layout = raw as unknown as Layout;
export { checkLayout, changesOf } from "./check.mjs";
