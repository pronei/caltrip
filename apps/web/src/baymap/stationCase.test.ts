import raw from "@caltrip/data/generated/network.json";
import { describe, expect, it } from "vitest";
import { pageNetwork } from "./server";
import { fixCase } from "./stationCase";

const names = (raw as unknown as { systems: { stations: { name: string }[] }[] }).systems.flatMap((s) => s.stations.map((x) => x.name));

describe("the casing of station names", () => {
  it("keeps initialisms in capitals, whatever the network file says", () => {
    expect(fixCase("Ucsf / Chase Center (16th St)")).toBe("UCSF / Chase Center (16th St)");
    expect(fixCase("Sfo")).toBe("SFO");
    expect(fixCase("Oak")).toBe("OAK");
    expect(fixCase("Oak St")).toBe("Oak St");
  });
  it("reaches the page's network: no initialism in small letters on the map, the lists or the diagram", { timeout: 30_000 }, () => {
    const shown = pageNetwork().stations.map((s) => s.name);
    expect(shown).toContain("SFO");
    expect(shown.filter((n) => /\b(Ucsf|Sfo|Sf|Nasa|Oak)\b(?! St)/.test(n))).toEqual([]);
  });
  it("is the builder's rule, on every name in the network file", async () => {
    const builder = (await import(/* @vite-ignore */ new URL("../../../../tools/map/lib/names.mjs", import.meta.url).href)) as { fixCase(n: string): string };
    expect(names.map(fixCase)).toEqual(names.map(builder.fixCase));
  });
});
