// @vitest-environment node
import { expect, it } from "vitest";

it("imports and reads reduced motion without a DOM", async () => {
  const m = await import("../src/lib/motion");
  expect(m.reducedMotion()).toBe(false);
});
