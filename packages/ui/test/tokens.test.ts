/// <reference types="node" />
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const tokensDir = resolve(__dirname, "../src/tokens");
const css = readFileSync(resolve(tokensDir, "tokens.css"), "utf8");

describe("motion variables in tokens.css", () => {
  const declarations = [
    "--ct-ease-arrive: cubic-bezier(0, 0, 0.2, 1);",
    "--ct-ease-depart: cubic-bezier(0.4, 0, 1, 0.6);",
    "--ct-ease-glide: cubic-bezier(0.3, 0, 0.2, 1);",
    "--ct-ease-roll: cubic-bezier(0.4, 0, 0.2, 1);",
    "--ct-ease-doors: var(--ct-ease-arrive);",
    "--ct-dur-roll: 180ms;",
    "--ct-dur-doors: 220ms;",
    "--ct-dur-stop: 320ms;",
    "--ct-dur-run: 600ms;",
    "--ct-dur-signal: 1600ms;",
    "--ct-dur-rest: 150ms;",
    "--ct-travel-1: 2px;",
    "--ct-travel-2: 8px;",
    "--ct-travel-3: 16px;",
    "--ct-travel-4: 24px;",
  ];
  it.each(declarations)("declares %s", (decl) => {
    expect(css).toContain(decl);
  });
});

describe("tokens.json", () => {
  it("carries no motion values (they live in motion.json)", () => {
    const keys = new Set<string>();
    const walk = (v: unknown) => {
      if (Array.isArray(v)) v.forEach(walk);
      else if (v && typeof v === "object") {
        for (const [k, child] of Object.entries(v)) {
          keys.add(k);
          walk(child);
        }
      }
    };
    const raw = readFileSync(resolve(tokensDir, "tokens.json"), "utf8");
    walk(JSON.parse(raw));
    for (const word of ["ease", "travel", "brake"]) {
      expect(keys.has(word)).toBe(false);
      expect(new RegExp(`\\b${word}\\b`).test(raw)).toBe(false);
    }
  });
});

/** WCAG relative luminance and contrast ratio, for `#rrggbb`. */
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

describe("system colours", () => {
  type Tok = { name: string; value: string | Record<string, string> };
  const t = JSON.parse(readFileSync(resolve(tokensDir, "tokens.json"), "utf8")) as { color: { tokens: Tok[] } };
  const color = (name: string, theme: "light" | "dark") => {
    const tok = t.color.tokens.find((x) => x.name === name);
    if (!tok) throw new Error(`no colour ${name}`);
    return typeof tok.value === "string" ? tok.value : tok.value[theme];
  };
  const SYSTEMS = ["system-bart", "system-vta", "system-muni", "system-ferry", "system-rail", "system-sacrt"];
  for (const name of SYSTEMS) {
    for (const theme of ["light", "dark"] as const) {
      it(`${name} is 3:1 against land and water in the ${theme} theme`, () => {
        expect(contrast(color(name, theme), color("canvas", theme))).toBeGreaterThanOrEqual(3);
        expect(contrast(color(name, theme), color("water", theme))).toBeGreaterThanOrEqual(3);
      });
    }
  }
  it("SacRT's is no other system's, nor signal's, in either theme", () => {
    for (const theme of ["light", "dark"] as const) {
      for (const other of ["system-bart", "system-vta", "system-muni", "system-ferry", "system-rail", "signal"]) {
        expect(deltaE76(color("system-sacrt", theme), color(other, theme))).toBeGreaterThanOrEqual(25);
      }
    }
  });
  it("each is in tokens.css", () => {
    for (const name of SYSTEMS) expect(css).toContain(`--ct-${name}:`);
  });
});

/** CIE L*a*b* (D65) for `#rrggbb`. */
function lab(hex: string): [number, number, number] {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  const x = (r * 0.4124 + g * 0.3576 + b * 0.1805) / 0.95047;
  const y = r * 0.2126 + g * 0.7152 + b * 0.0722;
  const z = (r * 0.0193 + g * 0.1192 + b * 0.9505) / 1.08883;
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];
}
const deltaE76 = (a: string, b: string) => Math.hypot(...lab(a).map((v, i) => v - lab(b)[i]));

describe("traffic ramp", () => {
  type Tok = { name: string; value: string | Record<string, string> };
  const t = JSON.parse(readFileSync(resolve(tokensDir, "tokens.json"), "utf8")) as { color: { tokens: Tok[] } };
  const color = (name: string, theme: "light" | "dark") => {
    const tok = t.color.tokens.find((x) => x.name === name);
    if (!tok) throw new Error(`no colour ${name}`);
    return typeof tok.value === "string" ? tok.value : tok.value[theme];
  };
  const STEPS = ["traffic-1", "traffic-2", "traffic-3", "traffic-4"];
  for (const theme of ["light", "dark"] as const) {
    for (const name of STEPS) {
      it(`${name} is 3:1 against land and roads in the ${theme} theme`, () => {
        expect(contrast(color(name, theme), color("canvas", theme))).toBeGreaterThanOrEqual(3);
        expect(contrast(color(name, theme), color("map-road", theme))).toBeGreaterThanOrEqual(3);
      });
      it(`${name} stays away from signal in the ${theme} theme`, () => {
        expect(deltaE76(color(name, theme), color("signal", theme))).toBeGreaterThanOrEqual(20);
      });
    }
    it(`no step is mistaken for a system's line in the ${theme} theme`, () => {
      for (const name of STEPS) {
        for (const sys of ["system-bart", "system-vta", "system-muni", "system-ferry", "system-rail", "system-sacrt"]) {
          expect(deltaE76(color(name, theme), color(sys, theme))).toBeGreaterThanOrEqual(15);
        }
      }
    });
    it(`the steps darken by at least 8 L* each, in order, in the ${theme} theme`, () => {
      for (let i = 1; i < STEPS.length; i++) {
        expect(lab(color(STEPS[i - 1], theme))[0] - lab(color(STEPS[i], theme))[0]).toBeGreaterThanOrEqual(8);
      }
    });
  }
  it("each is in tokens.css", () => {
    for (const name of STEPS) expect(css).toContain(`--ct-${name}:`);
  });
});

describe("type, corners and the card's edge", () => {
  type Style = { name: string; fontWeight: number; letterSpacing?: string; textTransform?: string };
  const tokens = JSON.parse(readFileSync(resolve(tokensDir, "tokens.json"), "utf8"));
  const style = (n: string): Style => tokens.type.groups.flatMap((g: { styles: Style[] }) => g.styles).find((s: Style) => s.name === n)!;
  it("headings are 650, and display and title are set tight", () => {
    for (const n of ["display", "title", "heading"]) expect(style(n).fontWeight).toBe(650);
    for (const n of ["display", "title"]) expect(style(n).letterSpacing).toBe("-0.02em");
  });
  it("a label is sentence case, and a badge keeps its capitals", () => {
    expect(style("label")).toEqual({ name: "label", fontSize: "13px", lineHeight: "16px", fontWeight: 500 });
    expect(style("badge").textTransform).toBe("uppercase");
  });
  const tok = (group: "radius" | "shadow", n: string): string => tokens[group].tokens.find((t: { name: string }) => t.name === n)!.value;
  it("a card's edge is its own theme's, in a dark block on a light page too", () => {
    // A var() resolves where the property is declared: on :root alone, every nested theme would inherit the page's edge.
    const block = css.match(/([^{}]*)\{[^{}]*--ct-shadow-card:/)![1];
    for (const sel of [":root", '[data-theme="light"]', '[data-theme="dark"]']) expect(block).toContain(sel);
  });
  it("corners step down, and a resting card is an edge with a 1px shadow", () => {
    expect([tok("radius", "radius-control"), tok("radius", "radius-card"), tok("radius", "radius-hero")]).toEqual(["10px", "14px", "18px"]);
    expect(tok("shadow", "shadow-card")).toBe("0 0 0 1px var(--ct-border), 0 1px 2px rgba(21,23,28,.05)");
  });
});
