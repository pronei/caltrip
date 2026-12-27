import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const MOTION = "packages/ui/src/components/motion.css";
const TOKENS = "packages/ui/src/tokens/tokens.css";
const APP = "apps/web/src/styles/app.css";

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}

/** CSS text of every .css file and every <style> block of every .astro file. */
function sources(): { file: string; css: string }[] {
  const files = [...walk(join(root, "packages/ui/src")), ...walk(join(root, "apps/web/src"))];
  const found: { file: string; css: string }[] = [];
  for (const f of files) {
    const file = relative(root, f);
    if (f.endsWith(".css")) found.push({ file, css: readFileSync(f, "utf8") });
    else if (f.endsWith(".astro")) {
      const blocks = [...readFileSync(f, "utf8").matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)];
      if (blocks.length) found.push({ file, css: blocks.map((b) => b[1]).join("\n") });
    }
  }
  return found;
}

const strip = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, "");
const offenders = (pick: (css: string) => string[]) =>
  sources().flatMap(({ file, css }) => pick(strip(css)).map((m) => `${file}: ${m}`));

describe("one motion grammar", () => {
  it("(a) @keyframes live only in motion.css and app.css", () => {
    const bad = sources()
      .filter(({ file }) => ![MOTION, APP].includes(file))
      .flatMap(({ file, css }) => [...strip(css).matchAll(/@keyframes\s+([\w-]+)/g)].map((m) => `${file}: ${m[1]}`));
    expect(bad).toEqual([]);
  });

  it("(b) cubic-bezier( lives only in tokens.css", () => {
    const bad = sources()
      .filter(({ file }) => file !== TOKENS)
      .flatMap(({ file, css }) => (strip(css).includes("cubic-bezier(") ? [file] : []));
    expect(bad).toEqual([]);
  });

  it("(c) literal times in transition/animation live only in tokens.css and motion.css", () => {
    const bad = sources()
      .filter(({ file }) => ![TOKENS, MOTION].includes(file))
      .flatMap(({ file, css }) =>
        [...strip(css).matchAll(/(?:transition|animation)[\w-]*\s*:[^;}]*/g)]
          .filter((m) => [...m[0].matchAll(/(?<![\w.-])(\d+(?:\.\d+)?|\.\d+)m?s\b/g)].some((t) => !/^0m?s$/.test(t[0])))
          .map((m) => `${file}: ${m[0].trim()}`),
      );
    expect(bad).toEqual([]);
  });

  it("motion.css defines every grammar class with a reduced-motion twin", () => {
    const css = readFileSync(join(root, MOTION), "utf8");
    for (const c of ["ct-arrive", "ct-depart", "ct-fade", "ct-draw", "ct-signal", "ct-signal-run", "ct-signal-once", "ct-swing", "ct-shimmer", "ct-stagger"]) {
      expect(css).toContain(`.${c}`);
    }
    expect(css).toMatch(/prefers-reduced-motion: reduce/);
  });

  it("ct-stagger holds the start state only for arrivals, so ct-depart keeps its end state", () => {
    const css = strip(readFileSync(join(root, MOTION), "utf8"));
    const rule = (selector: string) => new RegExp(`(^|\\})\\s*${selector.replace(/\./g, "\\.")}\\s*\\{([^}]*)\\}`).exec(css)?.[2] ?? "";
    expect(rule(".ct-stagger")).toContain("animation-delay");
    expect(rule(".ct-stagger")).not.toContain("animation-fill-mode");
    expect(rule(".ct-arrive.ct-stagger")).toMatch(/animation-fill-mode:\s*backwards/);
  });

  it("ct-arrive-solid travels without fading, and connection times use it (figures never fade)", () => {
    const css = strip(readFileSync(join(root, MOTION), "utf8"));
    const frames = /@keyframes\s+ct-arrive-solid\s*\{((?:[^{}]*\{[^}]*\})*[^{}]*)\}/.exec(css)?.[1];
    expect(frames).toBeDefined();
    expect(frames).toContain("transform");
    expect(frames).not.toContain("opacity");
    expect(css).toMatch(/\.ct-arrive-solid\.ct-stagger\s*\{\s*animation-fill-mode:\s*backwards/);
    expect(css).toMatch(/prefers-reduced-motion: reduce\)\s*\{[^}]*\.ct-arrive-solid[^}]*animation: none/);
    const card = readFileSync(join(root, "packages/ui/src/components/ConnectionCard/ConnectionCard.tsx"), "utf8");
    expect(card).toContain("ct-arrive-solid ct-stagger");
    expect(card).not.toMatch(/["'`\s]ct-arrive[\s"'`]/);
  });

  it("ct-swing and ct-signal-once play once, stop without overshoot and have a reduced-motion twin", () => {
    const css = strip(readFileSync(join(root, MOTION), "utf8"));
    const swing = /@keyframes\s+ct-swing\s*\{((?:[^{}]*\{[^}]*\})*[^{}]*)\}/.exec(css)?.[1] ?? "";
    // Two stops only: from the angle to rest, so nothing swings past the centre.
    expect(swing.match(/\{/g)?.length).toBe(2);
    expect(swing).toMatch(/to\s*\{\s*transform:\s*none/);
    for (const c of ["ct-swing", "ct-signal-once"]) {
      const rule = new RegExp(`\\.${c}\\s*\\{([^}]*)\\}`).exec(css)?.[1] ?? "";
      expect(rule).toContain("animation:");
      expect(rule).toContain("var(--ct-ease-arrive)");
      expect(rule).not.toContain("infinite");
      expect(css).toMatch(new RegExp(`prefers-reduced-motion: reduce\\)\\s*\\{[^}]*\\.${c}[^}]*animation: none`));
    }
  });

  it("PlatformPlan: every motion it uses has a reduced-motion twin, and only the banner dot's Signal loops", () => {
    const dir = join(root, "packages/ui/src/components/PlatformPlan");
    const tsx = readFileSync(join(dir, "PlatformPlan.tsx"), "utf8");
    const css = strip(readFileSync(join(dir, "PlatformPlan.module.css"), "utf8"));
    const motion = strip(readFileSync(join(root, MOTION), "utf8"));
    const reduced = /prefers-reduced-motion: reduce\)\s*\{([^}]*)\}/.exec(motion)?.[1] ?? "";
    const used = [...new Set([...tsx.matchAll(/["'`\s](ct-(?:arrive|arrive-solid|depart|fade|draw|signal|shimmer|stagger))(?=["'`\s])/g)].map((m) => m[1]))];
    expect(used.sort()).toEqual(["ct-arrive-solid", "ct-signal"]);
    for (const c of used) expect(reduced).toContain(`.${c}`);
    // Its own transitions stop under reduced motion; it declares no animation of its own.
    expect(css).not.toMatch(/(^|[;{\s])animation\s*:/);
    const ownReduced = /prefers-reduced-motion: reduce\)\s*\{([\s\S]*)\}\s*$/.exec(css)?.[1] ?? "";
    expect(css).toMatch(/transition:/);
    expect(ownReduced).toMatch(/\.pill\s*\{\s*transition:\s*none/);
    // The one loop: Signal, on the banner's dot.
    expect(tsx.match(/ct-signal/g)?.length).toBe(1);
    expect(tsx).toMatch(/s\.ring, "ct-signal"/);
  });
});
