/// <reference types="node" />
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const src = resolve(__dirname, "../src");
const read = (f: string) => readFileSync(resolve(src, f), "utf8");

describe("motion.css reaches the app", () => {
  it("base.css opens with an @import of motion.css (bare imports in index.ts are tree-shaken in the app)", () => {
    const css = read("base.css").replace(/\/\*[\s\S]*?\*\//g, "").trimStart();
    expect(css.startsWith('@import "./components/motion.css";')).toBe(true);
  });

  it("index.ts still imports it for the Design System bundle", () => {
    expect(read("index.ts")).toMatch(/import\s+["']\.\/components\/motion\.css["']/);
  });
});
