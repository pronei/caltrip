// Screenshots of the throwaway prototype. Usage: node shoot.mjs <playwright-node_modules> <base-url> <out-dir>
import { createRequire } from "node:module";
const [, , pw, base, out] = process.argv;
const { chromium } = createRequire(pw + "/")("playwright");
const DESK = { width: 1440, height: 900 }, PHONE = { width: 390, height: 844 };
const SHOTS = [
  ["01-bay-desktop", "index.html?view=bay", DESK],
  ["02-bart-only-line-colours", "index.html?view=bay&systems=bart", DESK],
  ["03-bay-traffic", "index.html?view=bay&traffic=1", DESK],
  ["04-peninsula-traffic", "index.html?view=peninsula&traffic=1", DESK],
  ["05-area-millbrae-phone", "index.html?view=millbrae", PHONE],
  ["06-bay-phone-dark", "index.html?view=bay&theme=dark", PHONE],
  ["07-station-states", "station.html", DESK],
  ["08-what-the-marks-say", "marks.html", DESK],
];
const only = process.argv[5]?.split(",");
const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
for (const [name, path, viewport] of SHOTS) {
  if (only && !only.some((o) => name.startsWith(o))) continue;
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  const errs = [];
  page.on("pageerror", (e) => errs.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") errs.push(m.text().slice(0, 200)); });
  await page.goto(`${base}/${path}`, { waitUntil: "load" });
  await page.waitForFunction(() => window.__ready === true, null, { timeout: 45000 }).catch(() => errs.push("never ready"));
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${out}/${name}.jpg`, type: "jpeg", quality: 82 });
  console.log(name, errs.length ? errs.slice(0, 3) : "ok");
  await ctx.close();
}
await browser.close();
