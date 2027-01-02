// A second build, served by a test itself. Playwright's own server has dist/; `pnpm build:e2e` also writes
// dist-listed/, the same site with Sacramento in the region switch.
import { createReadStream, existsSync, statSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { extname, join, resolve, sep } from "node:path";

const TYPES: Record<string, string> = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".webmanifest": "application/manifest+json", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".woff2": "font/woff2" };

/** Serves `folder` as Pages does (/x/ is /x/index.html, 404.html for anything else) on a free port. */
export async function serve(folder: string): Promise<{ url: string; close: () => void }> {
  const root = resolve(import.meta.dirname, "..", folder);
  if (!existsSync(join(root, "index.html"))) throw new Error(`No build in ${root}: run \`pnpm build:e2e\`.`);
  const server = createServer((req, res) => {
    const asked = resolve(root, `.${decodeURIComponent(new URL(req.url!, "http://x").pathname)}`);
    const file = asked === root || asked.startsWith(root + sep) ? [asked, join(asked, "index.html"), `${asked}.html`].find((f) => existsSync(f) && statSync(f).isFile()) : undefined;
    res.writeHead(file ? 200 : 404, { "content-type": TYPES[extname(file ?? ".html")] ?? "application/octet-stream" });
    createReadStream(file ?? join(root, "404.html")).pipe(res);
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, close: () => { server.closeAllConnections(); server.close(); } };
}
