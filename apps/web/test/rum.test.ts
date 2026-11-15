// RUM (WP5): the Cloudflare Web Analytics beacon is on the page only when the build has a token, and carries nothing
// but the token.
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { beforeAll, describe, expect, it } from "vitest";
import Rum from "../src/components/Rum.astro";

let container: AstroContainer;
beforeAll(async () => {
  container = await AstroContainer.create();
});

describe("Rum.astro", () => {
  it("renders nothing without a token", async () => {
    expect((await container.renderToString(Rum, { props: { token: "" } })).trim()).toBe("");
    expect((await container.renderToString(Rum, { props: { token: "   " } })).trim()).toBe("");
  });

  it("renders one deferred beacon with the token", async () => {
    const html = await container.renderToString(Rum, { props: { token: "abc123" } });
    expect(html.match(/<script/g)).toHaveLength(1);
    expect(html).toContain('src="https://static.cloudflareinsights.com/beacon.min.js"');
    expect(html).toMatch(/<script[^>]*\bdefer\b/);
    expect(html).toContain(`data-cf-beacon="{&quot;token&quot;:&quot;abc123&quot;,&quot;spa&quot;:false}"`);
  });

  it.skipIf(import.meta.env.PUBLIC_CF_BEACON_TOKEN)("reads the build's token, and is off without one", async () => {
    expect((await container.renderToString(Rum)).trim()).toBe("");
  });
});
