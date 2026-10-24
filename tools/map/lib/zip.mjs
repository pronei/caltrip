// Streams entries out of a zip archive using only node:zlib: enough for GTFS feeds (deflate or stored, no ZIP64).
import { createReadStream } from "node:fs";
import { open } from "node:fs/promises";
import { createInflateRaw } from "node:zlib";

export async function openZip(path) {
  const fh = await open(path, "r");
  const { size } = await fh.stat();
  const tail = Buffer.alloc(Math.min(size, 65557));
  await fh.read(tail, 0, tail.length, size - tail.length);
  const eocd = tail.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (eocd < 0) throw new Error(`${path}: not a zip archive`);
  const count = tail.readUInt16LE(eocd + 10);
  const cd = Buffer.alloc(tail.readUInt32LE(eocd + 12));
  await fh.read(cd, 0, cd.length, tail.readUInt32LE(eocd + 16));

  const entries = new Map();
  for (let i = 0, p = 0; i < count; i++) {
    if (cd.readUInt32LE(p) !== 0x02014b50) throw new Error(`${path}: bad central directory`);
    const nameLength = cd.readUInt16LE(p + 28);
    const name = cd.toString("utf8", p + 46, p + 46 + nameLength);
    const compressed = cd.readUInt32LE(p + 20);
    if (compressed === 0xffffffff) throw new Error(`${path}: ${name} needs ZIP64, which this reader does not handle`);
    entries.set(name.split("/").pop(), { method: cd.readUInt16LE(p + 10), compressed, offset: cd.readUInt32LE(p + 42) });
    p += 46 + nameLength + cd.readUInt16LE(p + 30) + cd.readUInt16LE(p + 32);
  }

  return {
    has: (name) => entries.has(name),
    /** A readable stream of the entry's uncompressed bytes. */
    async stream(name) {
      const e = entries.get(name);
      if (!e) throw new Error(`${path}: no ${name}`);
      const local = Buffer.alloc(30);
      await fh.read(local, 0, 30, e.offset);
      const start = e.offset + 30 + local.readUInt16LE(26) + local.readUInt16LE(28);
      const raw = createReadStream(path, { start, end: start + e.compressed - 1 });
      if (e.method === 0) return raw;
      if (e.method === 8) return raw.pipe(createInflateRaw());
      throw new Error(`${path}: ${name} uses compression method ${e.method}`);
    },
    close: () => fh.close(),
  };
}
