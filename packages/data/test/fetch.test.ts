/** The feed download, against a server of this test's own on 127.0.0.1. `url` sources only: a 511 source would read the key. */
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { strToU8, zipSync } from "fflate";
import { afterAll, beforeAll, expect, it } from "vitest";
// @ts-expect-error A plain script, without types.
import { fetchFeed, fetchProblem, unzipFeed } from "../scripts/fetch.mjs";

const zip = zipSync({ "gtfs/agency.txt": strToU8("agency_name\nSynthetic\n") });
let server: Server;
const source = (path: string) => ({ kind: "url", url: `http://127.0.0.1:${(server.address() as AddressInfo).port}${path}` });

beforeAll(async () => {
  server = createServer((req, res) => {
    if (req.url === "/feed.zip") res.end(zip);
    else if (req.url === "/page") res.setHeader("content-type", "text/html").end("<!doctype html><title>Moved</title>");
    else if (req.url === "/down") { res.statusCode = 503; res.end(zip); }
    else req.socket.destroy();
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
});
afterAll(() => new Promise((done) => server.close(done)));

it("returns the zip's bytes", async () => {
  const bytes = await fetchFeed(source("/feed.zip"), "Synthetic");
  expect(Buffer.from(bytes).equals(Buffer.from(zip))).toBe(true);
  expect(unzipFeed(bytes)).toEqual({ "agency.txt": "agency_name\nSynthetic\n" });
});

it("refuses an answer that is not a zip", async () => {
  await expect(fetchFeed(source("/page"), "Synthetic")).rejects.toThrow(/^Synthetic: the response is not a zip archive$/);
});

it("gives the status of an error answer", async () => {
  await expect(fetchFeed(source("/down"), "Synthetic")).rejects.toThrow(/^Synthetic: HTTP 503$/);
});

it("names the feed and the cause's code when the network fails, never the address", async () => {
  const error = await fetchFeed(source("/hang-up"), "Synthetic").catch((e: unknown) => e);
  expect(fetchProblem(error, "Synthetic")).toMatch(/^Synthetic: fetch failed \([A-Z_]+\)$/);
  const lookup = new TypeError("fetch failed", { cause: Object.assign(new Error("getaddrinfo ENOTFOUND example.org"), { code: "ENOTFOUND" }) });
  expect(fetchProblem(lookup, "Synthetic")).toBe("Synthetic: fetch failed (ENOTFOUND)");
  expect(fetchProblem(new TypeError("fetch failed"), "Synthetic")).toBe("Synthetic: fetch failed");
  expect(fetchProblem(new Error("Synthetic: HTTP 503"), "Synthetic")).toBe("Synthetic: HTTP 503");
});
