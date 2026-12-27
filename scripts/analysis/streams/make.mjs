#!/usr/bin/env node
/**
 * The streams the free rehearsal plays, made by the app's own server code (stock-analyst-platform ADR 1201, Amendment
 * 3, point 7). Free: no vendor, no model and no network, only the made-up company of app-streams.mjs.
 *
 *   node scripts/analysis/streams/make.mjs --app <a twiceover-app tree with its packages installed>
 *
 * Make them again whenever the app's Outlook, its frames or its release flags change. A flag the server has open is
 * named by hand, in app-streams.mjs. The commit they were made at is kept beside them, and the rehearsal says when the
 * live app is a later one.
 */
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { build } from "esbuild";

const here = fileURLToPath(new URL(".", import.meta.url));
const fixtures = join(here, "../../../test-fixtures/analysis/streams");

/** The app's own packages are found from the app's tree, whatever file asks for them. */
const fromApp = (app) => ({
  name: "from-app",
  setup(b) {
    b.onResolve({ filter: /^@app\// }, ({ path }) => ({ path: join(app, "apps", path.slice("@app/".length), "src/index.ts") }));
    b.onResolve({ filter: /^@twiceover\// }, ({ path, importer, pluginData }) => (pluginData === "asked" || !importer.startsWith(here) ? undefined : b.resolve(path, { resolveDir: join(app, "apps/core-api"), kind: "import-statement", pluginData: "asked" })));
    // Named by the Workers' classes, which this run never starts.
    b.onResolve({ filter: /^cloudflare:/ }, ({ path }) => ({ path, namespace: "worker-only" }));
    b.onLoad({ filter: /.*/, namespace: "worker-only" }, () => ({ contents: "export class DurableObject {}\nexport class WorkerEntrypoint {}\nexport const env = {};", loader: "js" }));
  },
});

const { values: a } = parseArgs({ options: { app: { type: "string" } } });
if (!a.app) {
  console.error("Streams: pass --app <a twiceover-app tree>");
  process.exit(1);
}
const app = resolve(a.app);
const git = (...args) => spawnSync("git", ["-C", app, ...args], { encoding: "utf8" }).stdout.trim();
const dir = mkdtempSync(join(tmpdir(), "analysis-streams-"));
try {
  const outfile = join(dir, "app-streams.mjs");
  await build({ entryPoints: [join(here, "app-streams.mjs")], outfile, bundle: true, platform: "node", format: "esm", target: "node22", plugins: [fromApp(app)], logLevel: "error", banner: { js: 'import { createRequire } from "node:module"; const require = createRequire(import.meta.url);' } });
  const r = spawnSync(process.execPath, [outfile], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0) throw new Error(r.stderr.slice(-4000));
  for (const [name, body] of Object.entries(JSON.parse(r.stdout))) writeFileSync(join(fixtures, `${name}.ndjson`), body);
  writeFileSync(join(fixtures, "made-with.json"), `${JSON.stringify({ app: `${git("rev-parse", "HEAD")}${git("status", "--porcelain") ? "-dirty" : ""}` })}\n`);
  console.log(`Made the streams in ${fixtures} with the app at ${git("rev-parse", "--short", "HEAD")}`);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
