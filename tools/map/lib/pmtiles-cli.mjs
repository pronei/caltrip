// The go-pmtiles CLI: `pmtiles` on PATH if there is one, otherwise the pinned release, downloaded once
// into .cache/bin and checked against the SHA-256 recorded here (the release publishes no checksums).
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { CACHE } from "./paths.mjs";

const VERSION = "1.31.2";
const RELEASES = {
  "linux-x64": ["go-pmtiles_1.31.2_Linux_x86_64.tar.gz", "3ed7dbf4ec2e6dfe5e25b6f70d1ffc932729f93c86db353bf514dd71010a312f"],
  "linux-arm64": ["go-pmtiles_1.31.2_Linux_arm64.tar.gz", "f8bd47e7ea866863489cad588fbaf2f31f42e5821f7a03f009b3769f05801cb1"],
  "darwin-arm64": ["go-pmtiles-1.31.2_Darwin_arm64.zip", "40528f7f616fcbf91207cd48c8fc023d213f6d86c0cbf1f748732803d1880f3d"],
  "darwin-x64": ["go-pmtiles-1.31.2_Darwin_x86_64.zip", "1f0dc02eee6c58312dd6c509faee1b5c32f0596568af1bf51f1b034e7a88a65b"],
};

export async function pmtilesCli() {
  try {
    execFileSync("pmtiles", ["version"], { stdio: "ignore" });
    return "pmtiles";
  } catch {}
  const bin = join(CACHE, "bin", "pmtiles");
  if (existsSync(bin)) return bin;

  const release = RELEASES[`${process.platform}-${process.arch}`];
  if (!release) throw new Error(`No pinned go-pmtiles build for ${process.platform}-${process.arch}; put pmtiles ${VERSION} on PATH.`);
  const [name, sha256] = release;
  const url = `https://github.com/protomaps/go-pmtiles/releases/download/v${VERSION}/${name}`;
  console.log(`Downloading ${url}`);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  const archive = Buffer.from(await res.arrayBuffer());
  const got = createHash("sha256").update(archive).digest("hex");
  if (got !== sha256) throw new Error(`${name}: SHA-256 ${got} does not match the pinned ${sha256}`);

  // Unpack in a fresh directory and keep only the binary.
  mkdirSync(CACHE, { recursive: true });
  const tmp = mkdtempSync(join(CACHE, "pmtiles-"));
  try {
    const file = join(tmp, name);
    writeFileSync(file, archive);
    if (name.endsWith(".tar.gz")) execFileSync("tar", ["-xzf", file, "-C", tmp, "pmtiles"]);
    else execFileSync("unzip", ["-q", "-o", file, "pmtiles", "-d", tmp]);
    mkdirSync(join(CACHE, "bin"), { recursive: true });
    copyFileSync(join(tmp, "pmtiles"), bin);
    chmodSync(bin, 0o755);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
  return bin;
}
