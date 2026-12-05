// @vitest-environment jsdom
// Now's line-at-a-glance key (#191): the service fetches positions every ~30 s to ~3 minutes depending on how many
// 511 keys it has, and Now holds only the vehicles view, which doesn't say which. So the key must not claim "about
// every minute" outright (true with three or more keys only).
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { GlanceTip } from "../src/islands/NowDeskIsland";

const text = (illustrative: boolean) => renderToString(createElement(GlanceTip, { illustrative })).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

describe("GlanceTip", () => {
  it("says how often 511 reports positions in words that hold for any number of keys", () => {
    const t = text(false);
    expect(t).toContain("511 reports positions every minute or so, and sometimes less often, so a train may be a little further on.");
    expect(t).not.toMatch(/about every minute/);
  });
  it("the illustrative key makes no claim about 511's interval", () => {
    expect(text(true)).not.toMatch(/every minute/);
  });
});
