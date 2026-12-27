// @ts-check
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "astro/config";
import preact from "@astrojs/preact";
import kitImports from "./kit-imports.mjs";

const require = createRequire(import.meta.url);
const preactDir = dirname(require.resolve("preact/package.json"));

// The timetable's version, fetch date and last day, for the sources card (src/lib/timetable-feed.ts).
const { version, fetchedAt, end } = JSON.parse(readFileSync(new URL("../../packages/data/generated/caltrain.json", import.meta.url), "utf8")).feed;

export default defineConfig({
  integrations: [preact({ compat: true })],
  output: "static",
  // `.onboxes.dev` lets boxes.dev public links and Project URLs reach the dev and preview servers.
  server: { host: true, port: 4321, allowedHosts: [".onboxes.dev"] },
  vite: {
    define: { __TIMETABLE_FEED__: JSON.stringify({ version, fetchedAt, end }) },
    // Each page gets the CSS of the kit components it uses, not the whole kit's (kit-imports.mjs, #256).
    plugins: [kitImports(fileURLToPath(new URL("../../packages/ui", import.meta.url)))],
    css: { modules: { localsConvention: "camelCase" } },
    // Preact, its hooks, compat and the JSX runtime in one chunk, cached once across pages and counted as framework.
    build: {
      // Hidden source maps (no sourceMappingURL comment) only when the deploy uploads them to Sentry; the workflow
      // deletes the .map files before Pages sees them, so riders never download them.
      sourcemap: process.env.SENTRY_SOURCEMAPS === "1" ? "hidden" : false,
      rolldownOptions: {
        output: { codeSplitting: { groups: [{ name: "preact", test: /[\\/]node_modules[\\/](\.pnpm[\\/][^\\/]+[\\/]node_modules[\\/])?preact[\\/]/ }] } },
      },
    },
    resolve: {
      dedupe: ["preact"],
      alias: [
        { find: /^react\/jsx(-dev)?-runtime$/, replacement: `${preactDir}/jsx-runtime/dist/jsxRuntime.mjs` },
        { find: /^preact\/jsx(-dev)?-runtime$/, replacement: `${preactDir}/jsx-runtime/dist/jsxRuntime.mjs` },
        { find: /^react-dom\/server$/, replacement: `${preactDir}/compat/server.mjs` },
        { find: /^react-dom\/client$/, replacement: `${preactDir}/compat/client.mjs` },
        { find: /^react(-dom)?$/, replacement: `${preactDir}/compat/dist/compat.mjs` },
      ],
    },
  },
});
