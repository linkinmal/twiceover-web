#!/usr/bin/env node
/**
 * The capture and the trim against the real app, at no cost: a locally built twiceover-app answers from a
 * made-up stream, and the capture tool reads its page as it would the live one. It proves the tool still finds
 * what it reads (the sections, the three cards, their dialog, the stamps), which a paid run would otherwise be
 * the first to test. Run it before a capture whenever the app has changed.
 *
 *   BUILD_CHANNEL=web pnpm --filter @twiceover/web build                      (in a twiceover-app tree)
 *   node scripts/analysis/rehearse.mjs --app-dist <that tree>/apps/web/dist    [--out <dir>]
 *
 *   node scripts/analysis/rehearse.mjs --live [--out <dir>]                    (the deployed app)
 *
 * A local build: the browser is held to this server and every other address is unreachable. `--live`: the deployed
 * app's own pages and code, with every `/api/` call answered inside the browser, so no analysis is asked of the
 * server and nothing is spent. It fails if one `/api/` answer comes from the server.
 */
import { createServer } from "node:http";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { extname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { main as trimMain } from "./trim.mjs";
import { CHROME_DEFAULT, readAnalysis } from "./browser.mjs";

const root = join(fileURLToPath(new URL(".", import.meta.url)), "../..");
export const FIXTURE = join(root, "test-fixtures/analysis/EXMP.admission.ndjson");

/** The made-up stock of the fixture: not one of the public ten, so it can never reach a page. */
export const EXMP = Object.freeze({
  ticker: "EXMP",
  company: "Example Machinery Corp.",
  next: { announced: true, date: "2027-02-18", timing: "after the close", source: "https://www.sec.gov/Archives/edgar/data/1/exmp-next.htm" },
  last: { date: "2026-11-05", source: "https://www.sec.gov/Archives/edgar/data/1/exmp-last.htm" },
});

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

/** Against a local build (`dist`), or against a deployed app (`live`) with every `/api/` call answered in the browser. */
export async function rehearse({ dist, live, out, chromePath = CHROME_DEFAULT, stream = readFileSync(FIXTURE, "utf8"), read = readAnalysis, log = console.log }) {
  if (!live && !existsSync(join(dist, "index.html"))) throw new Error(`no built app at ${dist}`);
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
    const at = "2027-01-04T19:13:00.000Z";
    const dir = join(out, "captures", EXMP.ticker, at.replace(/[:.]/g, "-"));
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "admission.ndjson"), got.body);
    writeFileSync(join(dir, "screen.json"), JSON.stringify({ ticker: EXMP.ticker, capturedAt: at, url: got.url, page: got.page, sections: got.sections, horizons: got.horizons, pageError: got.pageError }, null, 1) + "\n");
    log(`Captured the rehearsal into ${dir}`);
    if (got.pageError) throw new Error(`the page text is incomplete: ${got.pageError}`);
    trimMain(["--ticker", EXMP.ticker, "--captures", join(out, "captures"), "--out", join(out, "records")], { stocks: [EXMP], log });
    return { dir, record: JSON.parse(readFileSync(join(out, "records", "EXMP.json"), "utf8")) };
  } finally {
    s?.closeAllConnections();
    s?.close();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { values: a } = parseArgs({ options: { "app-dist": { type: "string" }, live: { type: "boolean" }, out: { type: "string" }, chrome: { type: "string", default: CHROME_DEFAULT } } });
  if (!a["app-dist"] && !a.live) {
    console.error("Rehearse: pass --app-dist <twiceover-app>/apps/web/dist, or --live for the deployed app");
    process.exit(1);
  }
  rehearse({ ...(a.live ? { live: "https://app.twiceover.io" } : { dist: resolve(a["app-dist"]) }), out: a.out ? resolve(a.out) : mkdtempSync(join(tmpdir(), "analysis-rehearsal-")), chromePath: a.chrome }).catch((e) => {
    console.error(`Rehearse: ${e.message}`);
    process.exit(1);
  });
}
