// Builds dist/ds/project/** in the shape the Design System artifact type reads:
//   tokens.json, tokens.css, README.md, fonts/*, components/{bundle.js,bundle.css,index.d.ts}, components/<Comp>/{README.md,preview.html}
//   and design-system.json with "editing": "code".
// Publish the folder with /design-sync (Claude Code) or the Artifact tool. Never edit the artifact by hand: this build replaces it.
// The output is reproducible: createdOnFiles comes from created-on-files.json, lastChange from git, and dist/ds-markers.json
// holds a content hash per published file and per component. --check builds twice and fails if any byte differs.
import { build } from "esbuild";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const ui = resolve(here, "../../packages/ui");
const out = resolve(here, "dist/ds/project");
const check = process.argv.includes("--check");
const NS = "Caltrain";
const TITLE = "Caltrip";

rmSync(resolve(here, "dist"), { recursive: true, force: true });
mkdirSync(join(out, "components"), { recursive: true });
mkdirSync(join(out, "fonts"), { recursive: true });

// 1. Components: every folder under src/components with a <Name>.tsx
const comps = readdirSync(join(ui, "src/components")).filter((n) => existsSync(join(ui, "src/components", n, `${n}.tsx`))).sort();
for (const n of comps) {
  for (const f of ["README.md", "preview.html"]) {
    const p = join(ui, "src/components", n, f);
    if (!existsSync(p)) throw new Error(`${n} is missing ${f}`);
  }
  const preview = readFileSync(join(ui, "src/components", n, "preview.html"), "utf8");
  if (!/^<!-- @dsCard group="[^"]+"( height=\d+)? -->/.test(preview)) throw new Error(`${n}/preview.html must start with the @dsCard marker`);
  cpSync(join(ui, "src/components", n, "README.md"), join(out, "components", n, "README.md"));
  cpSync(join(ui, "src/components", n, "preview.html"), join(out, "components", n, "preview.html"));
}

// 1b. The cover: a bare folder with only preview.html (a README or types beside it would make it a component).
mkdirSync(join(out, "components/Cover"), { recursive: true });
cpSync(join(ui, "src/cover/preview.html"), join(out, "components/Cover/preview.html"));

// 1d. The Motion card: like the cover, a bare folder with only preview.html. It mounts the motion runtime from the bundle.
mkdirSync(join(out, "components/Motion"), { recursive: true });
cpSync(join(ui, "src/motion/preview.html"), join(out, "components/Motion/preview.html"));

// 2. The bundle: one classic script assigning window.Caltrain, React from the page's globals.
const globals = {
  name: "react-globals",
  setup(b) {
    b.onResolve({ filter: /^react\/jsx-runtime$/ }, () => ({ path: "jsx-runtime", namespace: "g" }));
    b.onResolve({ filter: /^react-dom(\/client)?$/ }, () => ({ path: "react-dom", namespace: "g" }));
    b.onResolve({ filter: /^react$/ }, () => ({ path: "react", namespace: "g" }));
    b.onLoad({ filter: /.*/, namespace: "g" }, (a) => {
      if (a.path === "react") return { contents: "module.exports = window.React;", loader: "js" };
      if (a.path === "react-dom") return { contents: "module.exports = window.ReactDOM;", loader: "js" };
      return {
        loader: "js",
        contents: `const R = window.React; const h = R.createElement;
function jsx(t, p, k) { const { children, ...rest } = p || {}; if (k !== undefined) rest.key = k; return children === undefined ? h(t, rest) : h(t, rest, children); }
function jsxs(t, p, k) { const { children, ...rest } = p || {}; if (k !== undefined) rest.key = k; return h(t, rest, ...(Array.isArray(children) ? children : [children])); }
export { jsx, jsxs, jsx as jsxDEV }; export const Fragment = R.Fragment;`,
      };
    });
  },
};
const banner = `/* @ds-bundle: ${JSON.stringify({ format: 4, namespace: NS, components: comps.map((name) => ({ name })) })} */`;
await build({
  entryPoints: [join(ui, "src/index.ts")],
  bundle: true,
  format: "iife",
  globalName: NS,
  minify: true,
  jsx: "automatic",
  define: { "process.env.NODE_ENV": '"production"' },
  plugins: [globals],
  outfile: join(out, "components/bundle.js"),
  banner: { js: banner },
  legalComments: "none",
  logLevel: "warning",
});
const bundleJs = readFileSync(join(out, "components/bundle.js"), "utf8");
if (/<\/script|<!--/i.test(bundleJs)) throw new Error("bundle.js contains </script or <!--");

// 3. Types as docs: one index.d.ts from the emitted declarations.
execFileSync("npx", ["tsc", "-p", join(here, "tsconfig.dts.json")], { stdio: "inherit", cwd: here });
const dts = [];
const walk = (d) => { for (const f of readdirSync(d).sort()) { const p = join(d, f); statSync(p).isDirectory() ? walk(p) : f.endsWith(".d.ts") && f !== "index.d.ts" && f !== "css-modules.d.ts" && dts.push(p); } };
walk(resolve(here, "dist/types"));
const types = dts.map((p) => readFileSync(p, "utf8").split("\n").filter((l) => !/^import .* from "\.{1,2}\//.test(l) && !/^export \{\};?$/.test(l)).join("\n")).join("\n\n");
writeFileSync(join(out, "components/index.d.ts"), `// ${TITLE} — types of window.${NS}, generated from packages/ui\n${types}`);

// 4. Tokens, fonts, brand book.
cpSync(join(ui, "src/tokens/tokens.json"), join(out, "tokens.json"));
cpSync(join(ui, "src/tokens/tokens.css"), join(out, "tokens.css"));
const tokens = JSON.parse(readFileSync(join(ui, "src/tokens/tokens.json"), "utf8"));
// The artifact's preview frames load a stylesheet the page compiles from tokens.json (--canvas, --space-4, --font-sans),
// then bundle.css; they never load tokens.css. The components read --ct-*, so bundle.css carries tokens.css at its top.
{
  const css = join(out, "components/bundle.css");
  const tokensCss = readFileSync(join(out, "tokens.css"), "utf8");
  if (/<\/style/i.test(tokensCss)) throw new Error("tokens.css contains </style");
  writeFileSync(css, `/* tokens.css, inlined so the --ct-* variables reach every preview */\n${tokensCss}\n/* components */\n${readFileSync(css, "utf8")}`);
}
const fontSrc = {
  "fonts/archivo-variable.woff2": resolve(here, "node_modules/@fontsource-variable/archivo/files/archivo-latin-wght-normal.woff2"),
  "fonts/overpass-mono-variable.woff2": resolve(here, "node_modules/@fontsource-variable/overpass-mono/files/overpass-mono-latin-wght-normal.woff2"),
};
for (const f of tokens.type.fonts) {
  const src = fontSrc[f.file];
  if (!src || !existsSync(src)) throw new Error(`font file for ${f.family} not found: ${f.file}`);
  if (statSync(src).size > 1024 * 1024) throw new Error(`${f.file} is over 1 MB`);
  cpSync(src, join(out, f.file));
}
const brand = readFileSync(join(ui, "BRAND.md"), "utf8");
const index = comps.map((n) => `- **${n}** — ${readFileSync(join(ui, "src/components", n, "README.md"), "utf8").split(/\.\s|\.\n/)[0]}.`).join("\n");
writeFileSync(join(out, "README.md"), `${brand.trim()}

## Index

${index}

## Consuming this system

Load \`tokens.css\`, then \`components/bundle.css\`, then \`components/bundle.js\`, which assigns \`window.${NS}\` (React 18 or 19 from the page). On a Design canvas: \`<x-import component-from-global-scope="${NS}.Button" variant="primary">Start this trip</x-import>\`. In code: \`import { Button } from "@caltrip/ui"\`. Namespace: \`${NS}\`. Source: \`packages/ui\` in pronei/caltrip; this system is synced from code and read-only here.
`);

// 5. The index, marked as synced from code. Nothing here reads the clock, so a rebuild with no source change is byte-identical.
//    createdOnFiles is the published system's marker, pinned in created-on-files.json; lastChange is the last commit that touched the inputs.
const createdOnFiles = JSON.parse(readFileSync(join(here, "created-on-files.json"), "utf8"));
const inputs = [ui, here];
let last;
try {
  const [sha, at] = execFileSync("git", ["log", "-1", "--format=%h %cI", "--", ...inputs], { cwd: here, encoding: "utf8" }).trim().split(" ");
  if (sha) last = { sha, at: new Date(at).toISOString() };
  const dirty = execFileSync("git", ["status", "--porcelain", "--", ...inputs], { cwd: here, encoding: "utf8" }).trim();
  if (dirty) console.warn("uncommitted changes in packages/ui or tools/design-system: lastChange still names the last commit");
} catch {
  console.warn("no git history: lastChange falls back to createdOnFiles");
}
writeFileSync(join(out, "design-system.json"), JSON.stringify({
  v: 3, layout: "files", createdOnFiles, title: TITLE, namespace: NS, editing: "code",
  libraries: [{ name: "react", version: "18" }, { name: "react-dom", version: "18" }],
  sections: {}, groups: [], assetGroups: {}, blobs: {}, docs: { readme: "project/README.md", sections: [] },
  lastChange: { by: "Pranay", at: last?.at ?? createdOnFiles.at, via: `pnpm ds:build · pronei/caltrip${last ? `@${last.sha}` : ""}`, note: `${comps.length} components, ${tokens.color.tokens.length} colours` },
}, null, 2) + "\n");

// 6. Markers: a sha256 per published file, and per component one over its source folder, so a changed component changes only its own.
const sha = (buf) => createHash("sha256").update(buf).digest("hex");
const files = (d) => readdirSync(d, { recursive: true }).map(String).filter((f) => statSync(join(d, f)).isFile()).sort();
const markers = { files: {}, components: {} };
for (const f of files(resolve(out, ".."))) markers.files[f] = sha(readFileSync(join(out, "..", f)));
for (const n of comps) {
  const src = join(ui, "src/components", n);
  markers.components[n] = sha(files(src).map((f) => `${f}\0${sha(readFileSync(join(src, f)))}\n`).join(""));
}
writeFileSync(resolve(here, "dist/ds-markers.json"), JSON.stringify(markers, null, 2) + "\n");

// 7. --check: build again from scratch and compare every published byte.
if (check) {
  execFileSync(process.execPath, [fileURLToPath(import.meta.url)], { stdio: ["ignore", "ignore", "pipe"] });
  const again = JSON.parse(readFileSync(resolve(here, "dist/ds-markers.json"), "utf8"));
  const paths = [...new Set([...Object.keys(markers.files), ...Object.keys(again.files)])].sort();
  const differ = paths.filter((p) => markers.files[p] !== again.files[p]);
  if (differ.length) throw new Error(`ds:build is not reproducible; these files differ between two builds:\n  ${differ.join("\n  ")}`);
}

const size = (p) => (statSync(p).size / 1024).toFixed(1) + " KB";
console.log(`${check ? "checked" : "built"} ${comps.length} components → ${out}\n  bundle.js ${size(join(out, "components/bundle.js"))}, bundle.css ${size(join(out, "components/bundle.css"))}`);
