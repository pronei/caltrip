// feed (lib/gtfs.mjs) with a url source, against a local server: no outside network, no key. The zip is synthetic.
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, beforeEach, test } from "node:test";
import { bartFeed, feed } from "../lib/gtfs.mjs";
import { zip } from "./fixture-zip.mjs";

const body = zip({ "agency.txt": "agency_id,agency_name\nXX,Synthetic\n" });
let server, base, cacheDir;
let requests = 0;

before(async () => {
  server = createServer((req, res) => {
    requests++;
    if (req.url === "/feed.zip") res.writeHead(200, { "content-type": "application/zip" }).end(body);
    else if (req.url === "/html") res.writeHead(200, { "content-type": "text/html" }).end("<!doctype html><title>Moved</title>");
    else if (req.url === "/empty") res.writeHead(200).end();
    else res.writeHead(503).end("busy");
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());
beforeEach(() => {
  requests = 0;
  cacheDir = mkdtempSync(join(tmpdir(), "caltrip-feed-"));
});

const url = (path) => ({ kind: "url", url: `${base}${path}` });
const cached = () => readdirSync(cacheDir, { recursive: true }).filter((f) => /\.(zip|part)$/.test(f));
/** Runs `fn` with extra command-line arguments, then puts the real ones back. */
async function withArgs(args, fn) {
  const argv = process.argv;
  process.argv = [...argv, ...args];
  try {
    return await fn();
  } finally {
    process.argv = argv;
  }
}

test("a url source is downloaded once and cached", async (t) => {
  t.after(() => rmSync(cacheDir, { recursive: true }));
  const file = await feed(url("/feed.zip"), "Test", { cacheDir });
  assert.deepEqual(readFileSync(file), body);
  assert.equal(await feed(url("/feed.zip"), "Test", { cacheDir }), file);
  assert.equal(requests, 1);
  assert.equal(cached().length, 1);
  await withArgs(["--refresh"], () => feed(url("/feed.zip"), "Test", { cacheDir }));
  assert.equal(requests, 2, "--refresh downloads again");
});

test("a url source that answers HTML throws and leaves no file", async (t) => {
  t.after(() => rmSync(cacheDir, { recursive: true }));
  for (const path of ["/html", "/empty"]) await assert.rejects(feed(url(path), "Test", { cacheDir }), /Test.*not a zip archive/);
  assert.deepEqual(cached(), []);
});

test("a url source that answers 503 throws with the status", async (t) => {
  t.after(() => rmSync(cacheDir, { recursive: true }));
  await assert.rejects(feed(url("/down"), "Test", { cacheDir }), /Test.*HTTP 503/);
  assert.deepEqual(cached(), []);
});

test("--gtfs-<name>=<path> wins over any download", async (t) => {
  // RG and BART have real addresses. Should the flag stop working, these make the test fail before any request, and
  // with the key set no .env file is opened to look for one.
  const { fetch } = globalThis;
  const key = process.env.TRANSIT_511_API_KEY;
  globalThis.fetch = () => { throw new Error("the flag was ignored: this would have been a download"); };
  process.env.TRANSIT_511_API_KEY = "not-a-key";
  t.after(() => {
    globalThis.fetch = fetch;
    if (key === undefined) delete process.env.TRANSIT_511_API_KEY;
    else process.env.TRANSIT_511_API_KEY = key;
    rmSync(cacheDir, { recursive: true });
  });
  await withArgs(["--gtfs-test=/tmp/a.zip", "--gtfs-rg=/tmp/rg.zip", "--gtfs-bart=/tmp/bart.zip"], async () => {
    assert.equal(await feed(url("/feed.zip"), "Test", { cacheDir }), "/tmp/a.zip");
    assert.equal(await feed("RG"), "/tmp/rg.zip");
    assert.equal(await feed({ kind: "511", feed: "RG", operators: ["BA"] }), "/tmp/rg.zip");
    assert.equal(await bartFeed(), "/tmp/bart.zip");
  });
  assert.equal(requests, 0);
});

test("a url source needs a name", async (t) => {
  t.after(() => rmSync(cacheDir, { recursive: true }));
  await assert.rejects(feed(url("/feed.zip"), undefined, { cacheDir }), /needs a name/);
  assert.equal(requests, 0);
});
