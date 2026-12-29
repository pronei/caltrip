import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");

/** Files other packages own until they merge (WP34, WP35, WP36); whoever merges last empties this list. */
const NOT_YET = ["components/SavedTrip/", "components/LineStrip/", "islands/SavedTripIsland"];

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}

/** CSS text, without comments, of every .css file and every <style> block of every .astro file. */
const sources = [...walk(join(root, "packages/ui/src")), ...walk(join(root, "apps/web/src"))]
  .map((f) => ({ file: relative(root, f), text: /\.(css|astro)$/.test(f) ? readFileSync(f, "utf8") : "" }))
  .filter(({ file, text }) => text && !NOT_YET.some((n) => file.includes(n)))
  .map(({ file, text }) => ({
    file,
    css: (file.endsWith(".css") ? text : [...text.matchAll(/^<style[^>]*>([\s\S]*?)^<\/style>/gm)].map((m) => m[1]).join("\n")).replace(/\/\*[\s\S]*?\*\//g, ""),
  }));
const offenders = (rule: RegExp) => sources.flatMap(({ file, css }) => [...css.matchAll(rule)].map((m) => `${file}: ${m[0]}`));

describe("the kit's style rules hold in the kit and the app", () => {
  it("reads the kit's and the app's CSS", () => {
    for (const f of ["packages/ui/src/base.css", "apps/web/src/styles/app.css", "apps/web/src/pages/index.astro"]) expect(sources.map((s) => s.file)).toContain(f);
  });

  it("link blue is never a text colour", () => {
    expect(offenders(/(?<![\w-])color\s*:\s*var\(--ct-link\b[^;}]*/g)).toEqual([]);
  });

  // Fails until the hand-written capitals are swept (the plan's Task 5).
  it.fails("only the badge and the platform plan are set in capitals", () => {
    const bad = sources.flatMap(({ file, css }) => {
      if (file.includes("components/PlatformPlan/")) return [];
      const rest = file.endsWith("tokens/tokens.css") ? css.replace(/\.ct-text-badge\s*\{[^}]*\}/, "") : css;
      return /text-transform\s*:\s*uppercase/.test(rest) ? [file] : [];
    });
    expect(bad).toEqual([]);
  });

  it("an action link is the kit's, not a page's", () => {
    expect(offenders(/\.more(?![\w-])/g)).toEqual([]);
  });
});
