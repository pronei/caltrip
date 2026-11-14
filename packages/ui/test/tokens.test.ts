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
