/// <reference types="vitest/config" />
import { getViteConfig } from "astro/config";

// Astro's Vite config, so tests can render pages with the container API.
// 20 s a test, not 5: the diagram's tests take seconds when browsers and other checkouts share the machine.
export default getViteConfig({
  test: { include: ["src/**/*.test.ts", "src/**/*.test.tsx", "test/**/*.test.ts"], environment: "node", testTimeout: 20_000 },
});
