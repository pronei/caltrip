#!/usr/bin/env node
// Pictures of a Claude Design canvas, for a thread that can't open claude.ai in a browser. Every board in the
// canvas's project/canvas.json is rendered with Playwright's Chromium at its own size, and README.md lists the boards
// with their pages, sizes and the canvas's own notes. source/ keeps the boards' markup for exact copy and states.
// Input: a folder holding the canvas's files at their published paths, as the Artifact tool's `read` saves them:
// project/canvas.json and project/** (boards, stylesheets, the copied design system), artifact-type/dc-runtime.js
// (what each board loads as ./support.js), and every upload a board names as /_blob/<id>, saved as <id>.<ext>.
// Exits 1 when a board fails to render or asks for a file the folder doesn't have (the run lists them); 2 when the
// folder has no canvas.json or runtime, or Playwright's Chromium is missing.
// Usage: pnpm design:shots <folder> [--out docs/design/<slug>] [--from <artifact url>] [--boards Main,PlanDesk]
//                                   [--scale 2] [--no-sources]
import { copyFileSync, createReadStream, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, extname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif", ".webp": "image/webp", ".avif": "image/avif", ".woff2": "font/woff2", ".woff": "font/woff", ".ttf": "font/ttf", ".otf": "font/otf", ".mp4": "video/mp4", ".webm": "video/webm", ".pdf": "application/pdf", ".txt": "text/plain" };

const args = process.argv.slice(2);
const opt = (name) => { const i = args.indexOf(name); return i === -1 ? undefined : args[i + 1]; };
const valued = new Set(["--out", "--from", "--boards", "--scale"]);
const folderArg = args.find((a, i) => !a.startsWith("--") && !valued.has(args[i - 1]));
// pnpm runs this in apps/web; paths the caller gives are read from where they ran pnpm.
const callerDir = process.env.INIT_CWD ?? process.cwd();
const web = resolve(dirname(fileURLToPath(import.meta.url)), "..");
if (!folderArg) {
  console.error("design-shots: name the folder the canvas's files were saved in: pnpm design:shots <folder> [--out <dir>]");
  process.exit(2);
}
const folder = resolve(callerDir, folderArg);
const project = join(folder, "project");
const runtime = join(folder, "artifact-type", "dc-runtime.js");
const indexFile = join(project, "canvas.json");
for (const [file, what] of [[indexFile, "project/canvas.json"], [runtime, "artifact-type/dc-runtime.js"]]) {
  if (!existsSync(file)) {
    console.error(`design-shots: ${folder} has no ${what}. Read it from the canvas with the Artifact tool (read, paths) first.`);
    process.exit(2);
  }
}

const canvas = JSON.parse(readFileSync(indexFile, "utf8"));
const title = canvas.title || "Untitled canvas";
const slug = (s) => s.toLowerCase().replace(/\.dc\.html$/, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "canvas";
const out = resolve(callerDir, opt("--out") ?? join(web, "qa-output", "design", slug(title)));
const scale = Number(opt("--scale") ?? 1);
const only = opt("--boards")?.split(",").map((s) => s.trim().replace(/\.dc\.html$/, "")).filter(Boolean);
const boards = (canvas.order?.length ? canvas.order : Object.keys(canvas.boards ?? {}))
  .filter((name) => canvas.boards?.[name] && (!only || only.includes(name.replace(/\.dc\.html$/, ""))));
if (!boards.length) {
  console.error(`design-shots: no boards to render in ${indexFile}${only ? ` matching ${only.join(", ")}` : ""}.`);
  process.exit(2);
}

// The folder as the canvas serves it: project/ at the root, ./support.js is the runtime, /_blob/<id> an upload.
const missing = new Set();
const uploads = readdirSync(folder).filter((f) => /^[0-9a-f]{32}\.[a-z0-9]+$/i.test(f));
const server = createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url, "http://canvas").pathname);
  let file;
  if (path.endsWith("/support.js")) file = runtime;
  else if (path.startsWith("/_blob/")) {
    const id = path.split("/")[2] ?? "";
    const found = uploads.find((f) => f.startsWith(id + "."));
    file = found ? join(folder, found) : undefined;
  } else {
    file = resolve(project, "." + path);
    if (file !== project && !file.startsWith(project + sep)) return res.writeHead(403).end();
  }
  if (!file || !existsSync(file) || statSync(file).isDirectory()) {
    if (path !== "/favicon.ico") missing.add(path);
    return res.writeHead(404).end();
  }
  res.writeHead(200, { "content-type": TYPES[extname(file).toLowerCase()] ?? "application/octet-stream" });
  createReadStream(file).pipe(res);
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const base = `http://127.0.0.1:${server.address().port}`;

let browser;
try {
  browser = await chromium.launch();
} catch (e) {
  console.error(`design-shots: Playwright's Chromium won't start (${String(e.message).split("\n")[0]}).\nInstall the build the locked @playwright/test expects: pnpm --filter @caltrip/web exec playwright install chromium`);
  server.close();
  process.exit(2);
}

mkdirSync(out, { recursive: true });
const pad = String(boards.length).length;
const rows = [];
for (const [i, name] of boards.entries()) {
  const b = canvas.boards[name];
  const width = Math.round(b.w || 1280), height = Math.round(b.h || 800);
  const row = { name, title: b.title || name, page: b.page, width, height, interactive: !!b.is_interactive, shot: `${String(i + 1).padStart(pad, "0")}-${name.replace(/\.dc\.html$/, "")}.png`, errors: [] };
  rows.push(row);
  const before = new Set(missing);
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale, colorScheme: "light", reducedMotion: "reduce" });
  const page = await context.newPage();
  page.on("pageerror", (e) => row.errors.push(String(e.message ?? e).split("\n")[0]));
  page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) row.errors.push(m.text().slice(0, 200)); });
  try {
    await page.goto(`${base}/${encodeURIComponent(name)}`, { waitUntil: "load", timeout: 45_000 });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => {});
    await page.waitForTimeout(600);
    await page.screenshot({ path: join(out, row.shot), fullPage: true });
  } catch (e) {
    row.errors.push(String(e.message ?? e).split("\n")[0]);
    row.shot = null;
  }
  row.missing = [...missing].filter((p) => !before.has(p));
  await context.close();
}
await browser.close();
server.close();

// The boards' own markup beside the pictures: exact copy, data and states. The copied design system (project/ds/) is
// the kit this repository builds, so it stays out.
if (!args.includes("--no-sources")) {
  const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? (d.name === "ds" && dir === project ? [] : walk(join(dir, d.name))) : [join(dir, d.name)]));
  for (const file of walk(project).filter((f) => /\.(html|css|js|json|md|txt)$/i.test(f))) {
    const to = join(out, "source", relative(project, file));
    mkdirSync(dirname(to), { recursive: true });
    copyFileSync(file, to);
  }
}

const cell = (s) => String(s ?? "").replace(/\|/g, "\\|").replace(/\n+/g, " ");
const pageName = (id) => canvas.pages?.find((p) => p.id === id)?.name ?? id ?? "";
const notes = Object.values(canvas.notes ?? {}).filter((n) => n.text)
  .sort((a, b) => (canvas.pages ?? []).findIndex((p) => p.id === a.page) - (canvas.pages ?? []).findIndex((p) => p.id === b.page) || (a.y ?? 0) - (b.y ?? 0) || (a.x ?? 0) - (b.x ?? 0));
const systems = (canvas.designSystems ?? []).map((d) => `${d.title} (${d.artifact}, version ${d.version}, copied ${d.copiedAt})`);
const from = opt("--from");
const readme = [
  `# ${title}`,
  "",
  `Pictures of the Claude Design canvas **${title}**${from ? ` (${from})` : ""}, exported ${new Date().toLocaleDateString("en-CA")} with \`pnpm design:shots\`. Each board is rendered from the canvas's own files at its own size, so it is what the canvas shows; an interactive board shows its first state. \`source/\` holds each board's markup (\`*.dc.html\`), the canvas index (\`canvas.json\`) and the canvas's stylesheets: read them for exact copy, data and the states a picture doesn't show.`,
  ...(systems.length ? ["", `Design system on the canvas: ${systems.join("; ")}.`] : []),
  "",
  "## Boards",
  "",
  `| # | Board | ${canvas.pages?.length ? "Page | " : ""}Size | Picture |`,
  `| --- | --- | ${canvas.pages?.length ? "--- | " : ""}--- | --- |`,
  ...rows.map((r, i) => `| ${i + 1} | ${cell(r.title)}${r.interactive ? " (interactive)" : ""} | ${canvas.pages?.length ? `${cell(pageName(r.page))} | ` : ""}${r.width} × ${r.height} | ${r.shot ? `[${r.shot}](${r.shot})` : "not rendered"} |`),
  ...(notes.length ? ["", "## Notes on the canvas", "", ...notes.map((n) => `- ${canvas.pages?.length ? `*${cell(pageName(n.page))}*: ` : ""}${n.kind?.startsWith("title") ? `**${cell(n.text)}**` : cell(n.text)}`)] : []),
  "",
].join("\n");
writeFileSync(join(out, "README.md"), readme);

let failed = 0;
for (const r of rows) {
  const bad = !r.shot || r.errors.length || r.missing.length;
  failed += bad ? 1 : 0;
  console.log(`${r.shot ?? "(none)"}  ${r.width}×${r.height}  ${cell(r.title)}${bad ? `  ✗ ${[...r.errors, ...r.missing.map((p) => `missing ${p}`)].slice(0, 3).join("; ")}` : ""}`);
}
if (missing.size) console.log(`\nNot in ${folder} (read these from the canvas with the Artifact tool; an upload /_blob/<id> is read with the id as path):\n${[...missing].map((p) => `  ${p}`).join("\n")}`);
console.log(`\n${rows.length} boards: ${failed ? `${failed} incomplete` : "all rendered"}. Pictures, README.md and source/ in ${out}`);
process.exit(failed ? 1 : 0);
