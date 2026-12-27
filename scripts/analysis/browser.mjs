/**
 * One anonymous analysis, read through a real browser: a fresh profile opens the app's own `?ticker=` door, and
 * two things are kept, the admission response body and the text the page printed. No header, no cookie and no
 * profile survives the run (Security P-2). Everything read is data: nothing on the page or in the response is
 * ever run or followed (P-5).
 *
 * An error made here is a Fault: its message is ours, and what the app or the page said goes into its `detail`, which
 * no log and no ledger is given (src/analysis/fault.mjs).
 *
 * Chrome is driven over its DevTools protocol with Node's own WebSocket, so the site gains no dependency.
 */
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Fault, saidOf } from "../../src/analysis/fault.mjs";

export const CHROME_DEFAULT = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
export const ADMISSION_PATH = "/api/public/admission";
/** How long `close` waits for the browser to stop and its profile to go. */
const CLEAN_UP_MS = 10_000;
const INTERRUPTS = ["SIGINT", "SIGTERM", "SIGHUP"];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function until(what, fn, { timeoutMs, everyMs = 250 }) {
  const end = Date.now() + timeoutMs;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > end) throw new Fault(`timed out waiting for ${what}`);
    await sleep(everyMs);
  }
}

/**
 * What the app's server says when it turns an analysis away. Only these words are repeated: any other is somebody
 * else's text (a challenge page, a proxy's error).
 */
const REFUSALS = [
  "invalid-ticker",
  "unknown-symbol",
  "rate-limited",
  "abuse",
  "read-cap-reached",
  "daily-build-limit",
  "visitor-build-limit",
  "global-budget-unavailable",
  "synthesis-not-live",
  "synthesis-unavailable",
  "synthesis-failed",
  "symbol-table-unavailable",
  "public-admission-not-configured",
  "credential-on-public-route",
  "gateway-unreachable",
  "internal-error",
  "run-starting",
  "too-many-streams",
  "update-required",
];

/** An answer that is not an analysis, as a Fault: whether the app or Cloudflare refused, and for which known reason. */
export function refusedAnswer({ status, challenged = false, body }) {
  let said = null;
  try {
    said = JSON.parse(body);
  } catch {
    // Not JSON, so not the app's own refusal.
  }
  const known = REFUSALS.find((r) => r === said?.reason) ?? REFUSALS.find((r) => r === said?.error);
  const why = challenged ? "a Cloudflare challenge" : (known ?? "not a refusal this code knows");
  return new Fault(`the analysis request answered ${status}: ${why}`, body);
}

function connect(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    let id = 0;
    const pending = new Map();
    const listeners = [];
    const take = (data) => {
      const msg = JSON.parse(data);
      if (msg.id !== undefined) {
        const p = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) p?.reject(new Fault(`the browser refused ${p.method}`, msg.error.message));
        else p?.resolve(msg.result);
      } else for (const fn of listeners) fn(msg.method, msg.params);
    };
    ws.addEventListener("message", (m) => {
      try {
        take(m.data);
      } catch (e) {
        // Thrown out of here it would end the process, with the browser left running and the message printed whole.
        console.error(`WARNING: a message from the browser was not read (${saidOf(e)}).`);
      }
    });
    ws.addEventListener("error", () => reject(new Fault(`could not reach the browser at ${url}`)));
    ws.addEventListener("open", () =>
      resolve({
        send: (method, params = {}) =>
          new Promise((res, rej) => {
            pending.set(++id, { resolve: res, reject: rej, method });
            ws.send(JSON.stringify({ id, method, params }));
          }),
        on: (fn) => listeners.push(fn),
        close: () => ws.close(),
      }),
    );
  });
}

/**
 * Read what a reader sees. Runs in the page; returns plain strings. `build` is the app build that drew it. `outlook` is
 * the app's one-page Outlook, part by part, or null when the app drew something else there. A part it did not print is
 * null.
 */
const READ_PAGE = `(() => {
  const sections = {};
  for (const el of document.querySelectorAll('[data-engagement-section]')) {
    const k = el.getAttribute('data-engagement-section');
    sections[k] = ((sections[k] ?? '') + '\\n' + el.innerText).trim();
  }
  const one = document.querySelector('[data-engagement-section="outlook"] .outlook-page');
  const text = (selector) => one.querySelector(selector)?.innerText ?? null;
  const outlook = one && {
    at: text('.outlook-page__at'),
    word: text('.outlook-page__word'),
    from: text('.outlook-page__price > span'),
    price: text('.outlook-page__projected'),
    by: text('.outlook-page__by'),
    percent: text('.outlook-page__percent'),
    reason: text('.outlook-page__reason'),
    missing: text('.outlook-page__missing'),
    parts: [...one.querySelectorAll('.outlook-page__part')].map((el) => ({
      heading: el.querySelector('h3')?.innerText ?? null,
      paragraphs: [...el.querySelectorAll('p')].map((p) => p.innerText),
    })),
  };
  const build = document.querySelector('meta[name="build-stamp"]')?.getAttribute('content') ?? null;
  return { build, page: (document.querySelector('main') ?? document.body).innerText, sections, outlook };
})()`;

/**
 * The Outlook has settled: the one page, or what stands in its place, which is the trim's to judge (the cards the app
 * drew until 26 December 2026, or its notice that there is no price at any date).
 */
const READY = `(() => {
  const box = document.querySelector('[data-engagement-section="outlook"]');
  return Boolean(box) && !box.hasAttribute('aria-busy') && Boolean(box.querySelector('.outlook-page, [data-hz-card], .health-notice'));
})()`;

/**
 * The capture's Chrome, started with a fresh profile. `close` ends it and deletes the profile.
 *
 * `close` never throws: by then the caller may hold an answer that was paid for. What it could not clean up, it says.
 *
 * @param {{ chromePath?: string, headed?: boolean, chromeArgs?: string[] }} o
 */
export async function openBrowser({ chromePath = CHROME_DEFAULT, headed = false, chromeArgs = [] } = {}) {
  if (!existsSync(chromePath)) throw new Fault(`no browser at ${chromePath}; pass --chrome <path>`);
  const profile = mkdtempSync(join(tmpdir(), "analysis-capture-"));
  // Chrome on Linux leaves folders of its own in the temp folder, so it gets one that goes with the profile.
  const temp = join(profile, "tmp");
  mkdirSync(temp);
  const chrome = spawn(
    chromePath,
    [`--user-data-dir=${profile}`, "--remote-debugging-port=0", "--no-first-run", "--no-default-browser-check", "--disable-extensions", ...(headed ? [] : ["--headless=new"]), ...chromeArgs, "about:blank"],
    // A process group of its own, so that Chrome and every process it started can be ended together.
    { stdio: "ignore", detached: true, env: { ...process.env, TMPDIR: temp } },
  );
  /** Signal the whole group; false once nothing is left in it. */
  const signalAll = (signal) => {
    try {
      return process.kill(-chrome.pid, signal);
    } catch {
      return false;
    }
  };
  // In a group of its own Chrome no longer hears Ctrl-C or a closed terminal. It must not run on without this script,
  // which is what holds it to one analysis.
  const interrupted = (signal) => {
    signalAll("SIGKILL");
    process.kill(process.pid, signal);
  };
  for (const s of INTERRUPTS) process.once(s, interrupted);
  let cdp;
  const close = async () => {
    cdp?.close();
    const end = Date.now() + CLEAN_UP_MS;
    signalAll("SIGKILL");
    while (signalAll(0) && Date.now() < end) await sleep(50);
    for (const s of INTERRUPTS) process.off(s, interrupted);
    if (signalAll(0)) console.error("WARNING: the browser did not stop.");
    for (;;) {
      try {
        // Not rmSync's own `maxRetries`: Node 22 lists a folder once and then only repeats the last rmdir, so one
        // file written late defeats every retry (stock-analyst-platform#4594). Each turn here lists it again.
        return rmSync(profile, { recursive: true, force: true });
      } catch (e) {
        if (e.code !== "ENOTEMPTY" || Date.now() > end) return console.error(`WARNING: the browser's profile is still at ${profile}; delete it (${e.code}).`);
        await sleep(200);
      }
    }
  };
  try {
    const portFile = join(profile, "DevToolsActivePort");
    const port = await until("the browser to start", () => existsSync(portFile) && readFileSync(portFile, "utf8").split("\n")[0], { timeoutMs: 20_000 });
    const target = await until("a tab", async () => (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((t) => t.type === "page"), { timeoutMs: 10_000 });
    cdp = await connect(target.webSocketDebuggerUrl);
    return { cdp, close };
  } catch (e) {
    await close();
    throw e;
  }
}

/** Run an expression in the page and return its value. */
export async function evaluateIn(cdp, expression) {
  const r = await cdp.send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Fault("the page threw an error while it was read", JSON.stringify(r.exceptionDetails));
  return r.result.value;
}

/**
 * `chromeArgs` and `stub` are the rehearsal's. `chromeArgs` holds the browser to a local server. `stub` answers
 * every `/api/` request inside the browser, so against the real app nothing reaches its server.
 *
 * @param {{ appOrigin: string, ticker: string, chromePath?: string, headed?: boolean, timeoutMs?: number, chromeArgs?: string[], stub?: (method: string, pathname: string) => { status: number, type: string, body: string } }} o
 * @returns {Promise<{ url: string, body: string, build: string | null, page: string, sections: object, outlook: object | null, pageError: Error | null }>}
 *   `pageError` is the error itself: saidOf() makes it fit to print
 */
export async function readAnalysis({ appOrigin, ticker, chromePath = CHROME_DEFAULT, headed = false, timeoutMs = 300_000, chromeArgs = [], stub = null }) {
  const { cdp, close } = await openBrowser({ chromePath, headed, chromeArgs });
  try {
    let admissions = 0;
    let requestId = null;
    let status = null;
    let challenged = false;
    let finished = false;
    let failed = null;
    let reached = 0;
    cdp.on((method, p) => {
      // At most one analysis per run, whatever the page does: every later admission request is refused here.
      if (method === "Fetch.requestPaused" && stub) {
        const a = stub(p.request.method, new URL(p.request.url).pathname);
        const responseHeaders = [{ name: "content-type", value: a.type }, { name: "x-rehearsal", value: "1" }];
        cdp.send("Fetch.fulfillRequest", { requestId: p.requestId, responseCode: a.status, responseHeaders, body: Buffer.from(a.body).toString("base64") }).catch(() => {});
        return;
      }
      if (method === "Fetch.requestPaused") {
        const isPost = p.request.method === "POST";
        if (isPost) admissions++;
        const answer = isPost && admissions > 1 ? cdp.send("Fetch.failRequest", { requestId: p.requestId, errorReason: "BlockedByClient" }) : cdp.send("Fetch.continueRequest", { requestId: p.requestId });
        answer.catch(() => {});
        return;
      }
      if (method === "Network.requestWillBeSent" && p.request.method === "POST" && new URL(p.request.url).pathname === ADMISSION_PATH) requestId ??= p.requestId;
      // An `/api/` answer without the mark came from a server: the stub did not hold.
      if (stub && method === "Network.responseReceived" && new URL(p.response.url).pathname.startsWith("/api/") && !Object.keys(p.response.headers).some((h) => h.toLowerCase() === "x-rehearsal")) reached++;
      if (p.requestId !== requestId || requestId === null) return;
      if (method === "Network.responseReceived") {
        status = p.response.status;
        challenged = Object.entries(p.response.headers).some(([h, v]) => h.toLowerCase() === "cf-mitigated" && v === "challenge");
      }
      if (method === "Network.loadingFinished") finished = true;
      if (method === "Network.loadingFailed") failed = p.errorText;
    });
    await cdp.send("Network.enable", { maxResourceBufferSize: 20_000_000, maxTotalBufferSize: 40_000_000 });
    // A service worker would fetch outside the tab, past the one-analysis guard below.
    await cdp.send("Network.setBypassServiceWorker", { bypass: true });
    await cdp.send("Fetch.enable", { patterns: [{ urlPattern: stub ? "*/api/*" : `*${ADMISSION_PATH}` }] });
    await cdp.send("Page.enable");
    await cdp.send("Runtime.enable");
    // Tall and still: every section is laid out and nothing is mid-animation when its text is read.
    await cdp.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 8000, deviceScaleFactor: 1, mobile: false });
    await cdp.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });

    const url = new URL("/", appOrigin);
    url.searchParams.set("ticker", ticker);
    url.searchParams.set("utm_source", "qa");
    await cdp.send("Page.navigate", { url: url.href });

    const evaluate = (expression) => evaluateIn(cdp, expression);

    await until("the analysis request", () => requestId, { timeoutMs: 60_000 });
    await until("the analysis to finish", () => finished || failed, { timeoutMs });
    if (failed) throw new Fault(`the analysis request failed: ${/^net::ERR_[A-Z0-9_]+$/.test(failed) ? failed : "no network error named"}`, failed);
    const got = await cdp.send("Network.getResponseBody", { requestId });
    const body = got.base64Encoded ? Buffer.from(got.body, "base64").toString("utf8") : got.body;
    if (status !== 200) throw refusedAnswer({ status, challenged, body });

    // The response is kept even if the page never settles: it is what was paid for.
    let seen = null;
    let pageError = null;
    try {
      await until("the page to finish drawing", () => evaluate(READY), { timeoutMs: 30_000 });
      await sleep(1500);
      seen = await evaluate(READ_PAGE);
    } catch (e) {
      pageError = e;
      seen = await evaluate(READ_PAGE).catch(() => null);
    }
    if (reached) throw new Fault(`${reached} request(s) reached the app's server in a run that must reach none`);
    return { url: url.href, body, ...(seen ?? { build: null, page: "", sections: {}, outlook: null }), pageError };
  } finally {
    await close();
  }
}
