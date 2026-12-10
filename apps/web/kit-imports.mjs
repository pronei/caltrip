// The kit's barrel, `@caltrip/ui` (packages/ui/src/index.ts), re-exports every component, and every component imports
// its own CSS module. Astro gives a page each stylesheet that its module graph reaches *before* tree-shaking, so a
// single import from the barrel put the whole kit's CSS on every page: eleven render-blocking sheets and ~32 KB of
// inline styles, the map's included, in front of every first paint (#256, #136).
//
// This Vite plugin rewrites the app's named imports and re-exports from the barrel to the modules that define them,
// so a page's graph holds only the components it uses, and their CSS with them. The barrel's own side-effect imports
// (sr.css, motion.css: `.ct-sr` and the motion classes) travel with every rewritten statement. Code keeps importing
// from "@caltrip/ui"; the kit itself, its tests and the Design System build still read the barrel as it is.
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";

const FROM_KIT = /\b(import|export)\s*\{([^}]*)\}\s*from\s*["']@caltrip\/ui["'];?/g;

/** A module path from an `import`/`export … from "./x"` specifier, with the extension Vite would pick. */
function file(base, spec) {
  const p = resolve(dirname(base), spec);
  const found = [p, `${p}.tsx`, `${p}.ts`, `${p}/index.ts`].find((f) => existsSync(f) && statSync(f).isFile());
  if (!found) throw new Error(`kit-imports: can't find ${spec} from ${base}`);
  return found;
}

/** Value names a module exports by `export { a, b as c } from "./x"` (types skipped), with the module each comes from. */
function reexports(path) {
  const src = readFileSync(path, "utf8");
  const out = new Map();
  for (const m of src.matchAll(/^export\s+\{([^}]*)\}\s+from\s+["'](\.[^"']+)["'];?/gm)) {
    const target = file(path, m[2]);
    for (const s of m[1].split(",").map((x) => x.trim()).filter(Boolean)) {
      if (s.startsWith("type ")) continue;
      const [, name] = /(?:\S+\s+as\s+)?(\S+)$/.exec(s);
      out.set(name, target);
    }
  }
  // `export * from "./lib/motion"`: that module's own names, pointing at it (it re-exports and imports no CSS).
  for (const m of src.matchAll(/^export\s+\*\s+from\s+["'](\.[^"']+)["'];?/gm)) {
    const target = file(path, m[1]);
    for (const name of reexports(target).keys()) out.set(name, target);
  }
  return out;
}

/** The kit's barrel as a table: each value export's defining module, and the barrel's side-effect imports. */
export function kitTable(kitIndex) {
  const src = readFileSync(kitIndex, "utf8");
  const effects = [...src.matchAll(/^import\s+["'](\.[^"']+)["'];?/gm)].map((m) => resolve(dirname(kitIndex), m[1]));
  return { where: reexports(kitIndex), effects };
}

/** Rewrites `import { … } from "@caltrip/ui"` (and `export { … } from`) in `code`; null when there is none. */
export function rewriteKitImports(code, { where, effects }) {
  if (!code.includes("@caltrip/ui")) return null;
  let changed = false;
  const out = code.replace(FROM_KIT, (_all, kw, list) => {
    const groups = new Map();
    for (const s of list.split(",").map((x) => x.trim()).filter(Boolean)) {
      if (s.startsWith("type ")) continue; // type-only: nothing to load
      const name = /^(\S+)/.exec(s)[1];
      const target = where.get(name);
      if (!target) throw new Error(`kit-imports: "${name}" isn't a value the kit's barrel exports (packages/ui/src/index.ts)`);
      groups.set(target, [...(groups.get(target) ?? []), s]);
    }
    changed = true;
    return [
      ...effects.map((p) => `import ${JSON.stringify(p)};`),
      ...[...groups].map(([p, specs]) => `${kw} { ${specs.join(", ")} } from ${JSON.stringify(p)};`),
    ].join(" ");
  });
  // Anything else that loads the barrel (`import * as`, a default or side-effect import, `import()`, `export *`) would
  // bring the whole kit's CSS back to the page without a word: stop the build instead. Type-only imports load nothing.
  if (/["']@caltrip\/ui["']/.test(out.replace(/\b(?:import|export)\s+type\s*\{[^}]*\}\s*from\s*["']@caltrip\/ui["'];?/g, ""))) {
    throw new Error('kit-imports: import the kit by name (import { Button } from "@caltrip/ui"); other forms load the whole barrel and its CSS');
  }
  return changed ? out : null;
}

/** The Vite plugin. `kitDir` is packages/ui; modules inside it are left alone. */
export default function kitImports(kitDir) {
  const root = resolve(kitDir);
  const table = kitTable(resolve(root, "src/index.ts"));
  return {
    name: "caltrip:kit-imports",
    // Built pages only: the dev server and Vitest (whose tests mock "@caltrip/ui" itself) keep reading the barrel.
    apply: "build",
    // After TypeScript is stripped and .astro is compiled, so only value imports are left to rewrite.
    enforce: "post",
    transform(code, id) {
      if (id.startsWith(root) || id.includes("/node_modules/") || id.startsWith("\0")) return null;
      const out = rewriteKitImports(code, table);
      return out === null ? null : { code: out, map: null };
    },
  };
}
