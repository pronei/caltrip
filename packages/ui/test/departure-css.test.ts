import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const css = (p: string) => readFileSync(resolve(process.cwd(), "src/components", p), "utf8");

describe("DepartureRow module CSS", () => {
  const text = css("DepartureRow/DepartureRow.module.css");
  const rules = [...text.matchAll(/(?:^|\n)([^@\n{}][^{}\n]*)\{([^}]*)\}/g)].map((m) => ({ sel: m[1].trim(), body: m[2] }));

  it("the last non-reduced transition that reaches a linked row covers color and background-color", () => {
    // Rules that apply to an element with both .root and .link: a selector list naming either class alone.
    const hits = rules.filter((r) => r.sel.split(",").some((x) => [".root", ".link"].includes(x.trim())) && /transition:/.test(r.body));
    const last = hits[hits.length - 1];
    expect(last.sel).toContain(".link");
    expect(last.body).toMatch(/color var/);
    expect(last.body).toMatch(/background-color var/);
  });

  it("the rolling figure uses tabular figures", () => {
    expect(text).toMatch(/\.figure\s*\{[^}]*font-variant-numeric:\s*tabular-nums/);
  });
});

describe("boarding ring size", () => {
  it("the shared keyframe reads --ct-signal-scale, defaulting to 2.75", () => {
    expect(css("motion.css")).toContain("scale(var(--ct-signal-scale, 2.75))");
  });
  it("TrainChip's ring sets it to 1.4", () => {
    expect(css("TrainChip/TrainChip.module.css")).toMatch(/\.ring\s*\{[^}]*--ct-signal-scale:\s*1\.4/);
  });
});
