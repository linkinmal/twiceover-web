#!/usr/bin/env node
/**
 * The capture and the trim against the real app, at no cost: the app answers from made-up streams, and the capture tool
 * reads its page as it would the live one. It proves the tool still finds what it reads, which a paid run would
 * otherwise be the first to test. Run it just before every paid capture (ADR 1201 Amendment 3, point 7).
 *
 *   node scripts/analysis/rehearse.mjs --live [--out <dir>] [--case <name>]    (the deployed app)
 *
 *   BUILD_CHANNEL=web pnpm --filter @twiceover/web build                      (in a twiceover-app tree)
 *   node scripts/analysis/rehearse.mjs --app-dist <that tree>/apps/web/dist    [--out <dir>] [--case <name>]
 *
 * It plays what today's server sends in each way an analysis can end: a 3-month call, the same from the app's store, the
 * two splits, and no 3-month price. The streams are the app's own server code's work (streams/make.mjs); one typed by
 * hand stayed green while the live app drew another page. `--case cards` plays what the server sent until 26 December
 * 2026, and must be refused.
 *
 * A local build: the browser is held to this server and every other address is unreachable. `--live`: the deployed
 * app's own pages and code, with every `/api/` call answered inside the browser, so no analysis is asked of the
 * server and nothing is spent. It fails if one `/api/` answer comes from the server.
 */
import { createServer } from "node:http";
import { existsSync, mkdtempSync, readFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { extname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { Fault, saidOf } from "../../src/analysis/fault.mjs";
import { CHROME_DEFAULT, readAnalysis } from "./browser.mjs";
import { keepCapture } from "./capture.mjs";
import { main as trimMain } from "./trim.mjs";

export const STREAMS = join(fileURLToPath(new URL(".", import.meta.url)), "../../test-fixtures/analysis/streams");
export const streamOf = (name) => readFileSync(join(STREAMS, `${name}.ndjson`), "utf8");

/** What a record must hold after each stream, by whether it has a word and whether it is a split. */
const PRICE = "a price";
const SPLIT = "a split";
const NONE = "no price";
const held = (p) => (p?.split ? SPLIT : p?.price ? PRICE : NONE);
export const CASES = Object.freeze({ call: PRICE, "call-again": PRICE, split: SPLIT, "split-2-weeks": SPLIT, none: NONE });

/** The made-up stock of the streams: not one of the public ten, so it can never reach a page. */
export const EXMP = Object.freeze({
  ticker: "EXMP",
  company: "Example Machinery Corp.",
  next: { announced: true, date: "2027-02-18", timing: "after the close", source: "https://www.sec.gov/Archives/edgar/data/1/exmp-next.htm" },
  last: { date: "2026-11-05", source: "https://www.sec.gov/Archives/edgar/data/1/exmp-last.htm" },
});
/** A minute after the streams' own time. */
const AT = "2027-01-04T19:13:00.000Z";

const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2", ".webmanifest": "application/manifest+json" };

/** What stands in for the app's server: the made-up stream for the one analysis, signed out, every beacon swallowed. */
export const answer = (stream) => (method, pathname) => {
  if (pathname === "/api/public/admission" && method === "POST") return { status: 200, type: "application/x-ndjson", body: stream };
  return { status: method === "GET" ? 200 : 204, type: "application/json", body: method === "GET" ? "null" : "" };
};

export function server(dist, stream) {
  const api = answer(stream);
  const base = resolve(dist);
  return createServer((req, res) => {
    const { pathname } = new URL(req.url, "http://local");
    if (pathname.startsWith("/api/")) {
      const a = api(req.method, pathname);
      res.writeHead(a.status, { "content-type": a.type });
      return res.end(a.body || undefined);
    }
    let file = resolve(base, `.${decodeURIComponent(pathname)}`);
    if (file !== base && !file.startsWith(base + sep)) return res.writeHead(404).end();
    if (!existsSync(file) || statSync(file).isDirectory()) file = join(base, "index.html");
    res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" });
    res.end(readFileSync(file));
  });
}

/** One stream through the app's page, the capture and the trim. Throws unless the record holds what it should. */
async function play(name, { dist, live, out, chromePath, read, log }) {
  const stream = streamOf(name);
  const s = live ? null : server(dist, stream);
  if (s) await new Promise((r) => s.listen(0, "127.0.0.1", r));
  try {
    const got = await read({
      appOrigin: live ?? `http://127.0.0.1:${s.address().port}`,
      ticker: EXMP.ticker,
      chromePath,
      ...(live ? { stub: answer(stream) } : { chromeArgs: ["--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"] }),
      timeoutMs: 60_000,
    });
    const captures = join(out, name, "captures");
    const dir = join(captures, EXMP.ticker, AT.replace(/[:.]/g, "-"));
    const pageError = keepCapture(dir, { ticker: EXMP.ticker, at: AT, got });
    log(`Captured the rehearsal into ${dir}`);
    if (pageError) throw new Fault(`the page text is incomplete: ${pageError}`);
    const { record, refused } = trimMain(["--ticker", EXMP.ticker, "--captures", captures, "--out", join(out, name, "records")], { stocks: [EXMP], log });
    if (refused.length) throw new Fault("the trim refused a part of it, and nothing in these streams is to be refused");
    const want = CASES[name] ?? PRICE;
    if (held(record.projection) !== want) throw new Fault(`the record holds ${held(record.projection)}, and it should hold ${want}`);
    return { dir, record, build: got.build ?? null };
  } finally {
    s?.closeAllConnections();
    s?.close();
  }
}

/**
 * Against a local build (`dist`), or against a deployed app (`live`) with every `/api/` call answered in the browser.
 * Every case is played, so that one red run names all that is broken.
 */
export async function rehearse({ dist, live, out, chromePath = CHROME_DEFAULT, cases = Object.keys(CASES), read = readAnalysis, log = console.log }) {
  if (!live && !existsSync(join(dist, "index.html"))) throw new Fault(`no built app at ${dist}`);
  const done = {};
  const red = [];
  for (const name of cases) {
    log(`── ${name}`);
    try {
      done[name] = await play(name, { dist, live, out, chromePath, read, log });
    } catch (e) {
      log(`RED: ${saidOf(e)}`);
      red.push(`${name}: ${saidOf(e)}`);
    }
  }
  if (red.length) throw new Fault(`${red.length} of ${cases.length} red. ${red.join(". ")}`);
  const { app } = JSON.parse(readFileSync(join(STREAMS, "made-with.json"), "utf8"));
  const build = Object.values(done)[0]?.build;
  log(`Green: ${cases.join(", ")}.`);
  // The page is today's. The frames are only as new as the code that made them.
  if (build !== app) log(`WARNING: the app is at ${/^[0-9a-f]{40}(?:-dirty)?$/.test(build ?? "") ? build : "a build it does not name"} and the streams were made with ${app}. If its server changed in between, make them again (scripts/analysis/streams/make.mjs) before a paid capture.`);
  return done;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { values: a } = parseArgs({ options: { "app-dist": { type: "string" }, live: { type: "boolean" }, out: { type: "string" }, case: { type: "string" }, chrome: { type: "string", default: CHROME_DEFAULT } } });
  if (!a["app-dist"] && !a.live) {
    console.error("Rehearse: pass --app-dist <twiceover-app>/apps/web/dist, or --live for the deployed app");
    process.exit(1);
  }
  const out = a.out ? resolve(a.out) : mkdtempSync(join(tmpdir(), "analysis-rehearsal-"));
  rehearse({ ...(a.live ? { live: "https://app.twiceover.io" } : { dist: resolve(a["app-dist"]) }), out, chromePath: a.chrome, ...(a.case ? { cases: [a.case] } : {}) }).catch((e) => {
    console.error(`Rehearse: ${saidOf(e)}`);
    process.exit(1);
  });
}
