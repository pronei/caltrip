// Server-only door to the Lines diagram model: the one importer of @caltrip/data/diagram in apps/web.
// Only Astro frontmatter and /map/diagram.json.ts may import this module.
import { layout } from "@caltrip/data/diagram";
import { pageNetwork } from "../server";
import { buildDiagram, type DiagramModel } from "./model";

let cached: DiagramModel | null = null;

/** The built diagram model from the committed layout and weekly network file. */
export function diagramModel(): DiagramModel {
  return (cached ??= buildDiagram(layout, pageNetwork()));
}
