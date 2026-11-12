// The basemap's PMTiles source. Production tiles (PMTILES_URL, on R2) are read with HTTP range requests, as
// PMTiles intends. The committed dev fixture is small (0.36 MB), so it is fetched whole and read from memory
// instead: that works on any host, including Cloudflare Pages, which answers a range request with the whole file
// and a 200 (issue #57), and pmtiles' own FetchSource rejects that.
import type { RangeResponse, Source } from "pmtiles";

/** A PMTiles archive fetched in one request and sliced in memory. */
export class WholeFileSource implements Source {
  private bytes: Promise<ArrayBuffer> | null = null;

  constructor(
    private url: string,
    private fetcher: (url: string) => Promise<Response> = (u) => fetch(u),
  ) {}

  getKey(): string {
    return this.url;
  }

  private load(): Promise<ArrayBuffer> {
    this.bytes ??= this.fetcher(this.url).then((res) => {
      if (!res.ok) throw new Error(`${this.url}: HTTP ${res.status}`);
      return res.arrayBuffer();
    });
    // A failed fetch can be tried again on the next read.
    this.bytes.catch(() => (this.bytes = null));
    return this.bytes;
  }

  async getBytes(offset: number, length: number): Promise<RangeResponse> {
    const all = await this.load();
    return { data: all.slice(offset, offset + length) };
  }
}
