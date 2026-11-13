// @ts-check
import { defineConfig } from "astro/config";
import react from "@astrojs/react";

/**
 * The kit's component modules only import their own CSS module, so they are free of side effects: tell the
 * bundler, so an island that imports `{ Search }` from "@caltrip/ui" doesn't carry the whole kit with it.
 * (`index.ts` keeps its side effect: it imports the shared `.ct-sr` rule.)
 * @returns {import("vite").Plugin}
 */
const kitTreeShaking = () => ({
  name: "caltrip-kit-tree-shaking",
  enforce: "post",
  transform(code, id) {
    if (/\/packages\/ui\/src\/(components|lib)\/.+\.tsx?$/.test(id)) return { code, map: null, moduleSideEffects: false };
  },
});

export default defineConfig({
  integrations: [react()],
  output: "static",
  // `.onboxes.dev` lets boxes.dev public links and Project URLs reach the dev and preview servers.
  server: { host: true, port: 4321, allowedHosts: [".onboxes.dev"] },
  vite: { css: { modules: { localsConvention: "camelCase" } }, plugins: [kitTreeShaking()] },
});
