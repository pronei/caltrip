// Read a local PMTiles archive with the pmtiles library (which only ships browser and HTTP sources).
import { open } from "node:fs/promises";
import { PMTiles } from "pmtiles";

export async function openArchive(path) {
  const fh = await open(path, "r");
  const source = {
    getKey: () => path,
    async getBytes(offset, length) {
      const buf = Buffer.alloc(length);
      const { bytesRead } = await fh.read(buf, 0, length, offset);
      return { data: buf.buffer.slice(buf.byteOffset, buf.byteOffset + bytesRead) };
    },
  };
  return { archive: new PMTiles(source), close: () => fh.close() };
}

const lon2x = (lon, z) => Math.floor(((lon + 180) / 360) * 2 ** z);
const lat2y = (lat, z) => {
  const r = (lat * Math.PI) / 180;
  return Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z);
};

/** Every tile address covering bbox at zoom z, with a one-tile margin (extracts round outwards). */
export function* tilesCovering([west, south, east, north], z) {
  const max = 2 ** z - 1;
  const x0 = Math.max(0, lon2x(west, z) - 1), x1 = Math.min(max, lon2x(east, z) + 1);
  const y0 = Math.max(0, lat2y(north, z) - 1), y1 = Math.min(max, lat2y(south, z) + 1);
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) yield [z, x, y];
}
