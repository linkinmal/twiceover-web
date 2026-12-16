#!/usr/bin/env node
/**
 * The blog's block scripts: src/playables/<slug>/client.mjs -> public/js/blog-<slug>.js (ADR 1088 Decision 1,
 * ADR 1127 Decision 4). Each block script imports the same pure math the build used to render the finished page,
 * so the page and the script cannot disagree; esbuild folds the imports into one classic file. Run by `prebuild`,
 * and by `dev` through the same script. The output is generated and not committed (like src/styles/tokens.css);
 * the reviewed file is the source, and BLOG_SCRIPTS (ci/content-rules.mjs) is derived from the same directories: a
 * folder whose name is not a slug fails here, before anything is built, and what is built is checked against the list.
 */
import { build } from "esbuild";
import { readdirSync, rmSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { deriveBlogScripts } from "../ci/content-rules.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const srcDir = join(root, "src/playables");
const defaultOutDir = join(root, "public/js");

/** The bundle name for each client file: `blog-<slug>`, the slug being the folder's name. */
export function blockNames(playablesDir = srcDir) {
  return deriveBlogScripts(playablesDir).map((u) => u.slice("/js/blog-".length, -".js".length));
}

const SEARCH_ENTRY = join(root, "src/blog/search/client.mjs");
/** The search box's bundle and the data module it imports on focus (ADR 1197): one reviewed file, one literal. */
export const SEARCH_SCRIPT = "/js/blog-search.js";
export const SEARCH_DATA = "/js/blog-search-index.js";

const OPTIONS = { bundle: true, format: "iife", target: "es2020", minify: false, legalComments: "none", logLevel: "warning" };

/** Builds the search bundle. The data module stays an `import()` of its address: the site's build writes it. */
export async function buildSearchScript({ outDir = defaultOutDir } = {}) {
  // Whitespace only (ADR 1197 Decision 8): names and strings stay, so the gate still reads the link function. Full
  // minify renames them, and is not adopted without Security. Built as a module and wrapped by hand: an IIFE build with
  // an external import carries esbuild's unused require helpers, about 0.4 KB gz of dead code. The bundle has no
  // static import or export, so the wrapper keeps every name off the page's globals.
  await build({
    ...OPTIONS,
    format: "esm",
    banner: { js: "(()=>{" },
    footer: { js: "})();" },
    minifyWhitespace: true,
    entryPoints: [SEARCH_ENTRY],
    outfile: join(outDir, "blog-search.js"),
    external: [SEARCH_DATA],
  });
  return SEARCH_SCRIPT;
}

/**
 * Builds one bundle per client file. A folder whose name is not a slug throws before anything is written. That the
 * bundles in dist/js are the derived list and nothing else is checked on the built site by ci/check-entry-box.mjs,
 * from the checkout and not from this script.
 */
export async function buildBlogScripts({ playablesDir = srcDir, outDir = defaultOutDir } = {}) {
  const names = blockNames(playablesDir);
  // Stale output from a renamed or removed client file goes first.
  for (const f of readdirSync(outDir)) if (/^blog-.*\.js$/.test(f)) rmSync(join(outDir, f));
  await Promise.all(
    names.map((name) =>
      build({ ...OPTIONS, entryPoints: [join(playablesDir, name, "client.mjs")], outfile: join(outDir, `blog-${name}.js`) }),
    ),
  );
  return names.map((n) => `/js/blog-${n}.js`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const built = [...(await buildBlogScripts()), await buildSearchScript()];
  console.log(`Blog block scripts built: ${built.join(", ")}`);
}
