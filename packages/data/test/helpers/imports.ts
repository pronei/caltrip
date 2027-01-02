/** Follows a module's imports through the source, type-only ones included. */
import { readFileSync } from "node:fs";

/**
 * Every module of this package that `entry` reaches by relative imports and re-exports, itself included, as paths under
 * `src/`. `lazy` follows `import(…)` too. `check` sees each import first, packages' too.
 */
export function reachedFrom(entry: URL, { lazy = false, check }: { lazy?: boolean; check?: (spec: string, from: URL) => void } = {}): string[] {
  const seen = new Set<string>();
  const walk = (url: URL) => {
    if (seen.has(url.href)) return;
    seen.add(url.href);
    const source = readFileSync(url, "utf8");
    const found = [...source.matchAll(/^(?:import|export)[^;]*?from\s+"([^"]+)"/gms), ...source.matchAll(/^import\s+"([^"]+)"/gm)];
    if (lazy) found.push(...source.matchAll(/\bimport\s*\(\s*"([^"]+)"/g));
    for (const [, spec] of found) {
      check?.(spec!, url);
      if (spec!.startsWith(".")) walk(new URL(spec!, url));
    }
  };
  walk(entry);
  return [...seen].map((href) => href.split("/src/")[1] ?? href).sort();
}
