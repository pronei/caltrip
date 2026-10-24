// @ts-check
import { defineConfig } from "astro/config";
import react from "@astrojs/react";

export default defineConfig({
  integrations: [react()],
  output: "static",
  // `.onboxes.dev` lets boxes.dev public links and Project URLs reach the dev and preview servers.
  server: { host: true, port: 4321, allowedHosts: [".onboxes.dev"] },
  vite: { css: { modules: { localsConvention: "camelCase" } } },
});
