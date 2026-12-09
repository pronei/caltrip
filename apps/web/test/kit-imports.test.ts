// The kit-imports build plugin (#256): a page's module graph must reach only the kit components it uses, so Astro
// gives it only their CSS. The barrel re-exports the whole kit; these rewrites are what keep it off every page.
import { join } from "node:path";
import { describe, expect, it } from "vitest";
// @ts-expect-error: a plain .mjs module beside astro.config.mjs, without types
import { kitTable, rewriteKitImports } from "../kit-imports.mjs";

const kit = join(__dirname, "../../../packages/ui/src");
const table = kitTable(join(kit, "index.ts")) as { where: Map<string, string>; effects: string[] };
const rewrite = (code: string) => rewriteKitImports(code, table) as string | null;

describe("kitTable", () => {
  it("finds each component's own module", () => {
    expect(table.where.get("Button")).toBe(join(kit, "components/Button/Button.tsx"));
    expect(table.where.get("LINE_STRIP_HEIGHT")).toBe(join(kit, "components/LineStrip/height.ts"));
  });
  it("follows `export *` to the motion library", () => {
    expect(table.where.get("tick")).toBe(join(kit, "lib/motion/index.ts"));
    expect(table.where.get("CarryItem")).toBe(join(kit, "lib/motion/index.ts"));
  });
  it("skips type-only exports", () => {
    expect(table.where.has("ButtonProps")).toBe(false);
  });
  it("keeps the barrel's global CSS (.ct-sr and the motion classes)", () => {
    expect(table.effects).toEqual([join(kit, "components/sr.css"), join(kit, "components/motion.css")]);
  });
});

describe("rewriteKitImports", () => {
  it("imports each name from its module, after the barrel's global CSS", () => {
    const out = rewrite('import { Button, Icon as I, tick } from "@caltrip/ui";\nI();')!;
    expect(out).not.toContain('"@caltrip/ui"');
    expect(out).toContain(`import ${JSON.stringify(join(kit, "components/sr.css"))};`);
    expect(out).toContain(`import { Button } from ${JSON.stringify(join(kit, "components/Button/Button.tsx"))};`);
    expect(out).toContain(`import { Icon as I } from ${JSON.stringify(join(kit, "components/Icon/Icon.tsx"))};`);
    expect(out).toContain(`import { tick } from ${JSON.stringify(join(kit, "lib/motion/index.ts"))};`);
    expect(out.indexOf("sr.css")).toBeLessThan(out.indexOf("Button.tsx"));
  });
  it("rewrites re-exports too", () => {
    expect(rewrite('export { CarryItem as Row } from "@caltrip/ui";')).toContain(`export { CarryItem as Row } from ${JSON.stringify(join(kit, "lib/motion/index.ts"))};`);
  });
  it("drops type-only names and leaves type-only imports alone", () => {
    const out = rewrite('import { type TabId, TabBar } from "@caltrip/ui";')!;
    expect(out).not.toContain("TabId");
    expect(rewrite('import type { TabId } from "@caltrip/ui";')).toBeNull();
  });
  it("leaves code without the barrel untouched", () => {
    expect(rewrite('import { h } from "preact";')).toBeNull();
  });
  it("stops on a name the barrel doesn't export", () => {
    expect(() => rewrite('import { Nope } from "@caltrip/ui";')).toThrow(/Nope/);
  });
  it("stops on forms that would load the whole barrel", () => {
    for (const code of ['import * as ui from "@caltrip/ui";', 'import ui from "@caltrip/ui";', 'import "@caltrip/ui";', 'const m = import("@caltrip/ui");', 'export * from "@caltrip/ui";']) {
      expect(() => rewrite(code), code).toThrow(/by name/);
    }
  });
});
