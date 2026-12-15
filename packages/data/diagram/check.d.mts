import type { Network, SystemId } from "../src/network/types.ts";
import type { Layout } from "./index.ts";

/**
 * The other systems a rider can change to at each station, by station id — mirrors
 * apps/web/src/baymap/server.ts › changesOf so the layout check needs no app imports.
 */
export function changesOf(network: Network): Map<string, SystemId[]>;

/**
 * Validates `layout` against `network`, returning one message per fault (empty array when valid).
 */
export function checkLayout(layout: Layout, network: Network): string[];
