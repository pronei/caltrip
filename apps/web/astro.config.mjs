// @ts-check
import { defineConfig } from "astro/config";
import react from "@astrojs/react";

export default defineConfig({
  integrations: [react()],
  output: "static",
  server: { host: true, port: 4321 },
  vite: { css: { modules: { localsConvention: "camelCase" } } },
});
