import { readFileSync } from "node:fs";
import { PMTiles } from "pmtiles";
import { describe, expect, it, vi } from "vitest";
import { WholeFileSource } from "./tiles";

const fixture = readFileSync(new URL("../../public/map/dev.pmtiles", import.meta.url));
const buffer = fixture.buffer.slice(fixture.byteOffset, fixture.byteOffset + fixture.byteLength) as ArrayBuffer;

describe("the dev fixture on a host that ignores Range (#57)", () => {
  it("is read whole, once, and served from memory", async () => {
    const fetcher = vi.fn(async () => new Response(buffer, { status: 200 }));
    const archive = new PMTiles(new WholeFileSource("http://host/map/dev.pmtiles", fetcher));
    const header = await archive.getHeader();
    expect([header.minZoom, header.maxZoom]).toEqual([7, 10]);
    expect(await archive.getZxy(7, 20, 49)).toBeDefined();
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher).toHaveBeenCalledWith("http://host/map/dev.pmtiles");
  });

  it("fails loudly when the file cannot be fetched, so the map can drop the basemap and say so", async () => {
    const archive = new PMTiles(new WholeFileSource("http://host/map/dev.pmtiles", async () => new Response("", { status: 404 })));
    await expect(archive.getHeader()).rejects.toThrow(/404/);
  });
});
