#!/usr/bin/env node
/**
 * Does the live app let in a browser from this machine? Free, and it cannot start an analysis (ADR 1201 Amendment 2,
 * stock-analyst-platform#4594).
 *
 *   node scripts/analysis/admitted.mjs [--chrome <path>]
 *
 * It opens the live app in the capture's own Chrome and asks the analysis route for a stock with no name. Our server
 * refuses that before any work. So our own refusal means the browser was let in, and anything else (a challenge, a
 * block page) means it was not. That a real analysis is served to such a browser, only a real capture shows.
 *
 * The one request is fixed here. The browser drops every other `/api/` request, the page's own included.
 */
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { saidOf } from "../../src/analysis/fault.mjs";
import { ADMISSION_PATH, CHROME_DEFAULT, evaluateIn, openBrowser, until } from "./browser.mjs";

export const APP = "https://app.twiceover.io";
export const QUESTION = JSON.stringify({ ticker: "" });

/** True for the one request that may leave the browser: the question, word for word, to this app. */
export const isTheQuestion = (request, app = APP) => request.method === "POST" && request.url === `${app}${ADMISSION_PATH}` && request.postData === QUESTION;

/** Our own refusal, exactly, or what came instead. Never the text of the answer: this log is public. */
export function verdict({ status, type, mitigated, ray, body }) {
  let said = null;
  try {
    said = JSON.parse(body);
  } catch {
    // Not JSON, so not ours.
  }
  if (status === 400 && said?.ok === false && said?.error === "invalid-ticker") return { admitted: true, line: "Let in: the app's own server refused the empty symbol (400, invalid-ticker)." };
  return { admitted: false, line: `Not let in, or not our answer: status ${status}, type ${type ?? "none"}, cf-mitigated ${mitigated ?? "none"}, cf-ray ${ray ?? "none"}.` };
}

const ASK = `(async () => {
  const r = await fetch(${JSON.stringify(ADMISSION_PATH)}, { method: "POST", headers: { "content-type": "application/json" }, body: ${JSON.stringify(QUESTION)} });
  const h = (name) => r.headers.get(name);
  return { status: r.status, type: h("content-type"), mitigated: h("cf-mitigated"), ray: h("cf-ray"), body: await r.text() };
})()`;

export async function ask({ app = APP, chromePath = CHROME_DEFAULT, chromeArgs = [] } = {}) {
  const { cdp, close } = await openBrowser({ chromePath, chromeArgs });
  try {
    let asked = 0;
    cdp.on((method, p) => {
      if (method !== "Fetch.requestPaused") return;
      const pass = asked === 0 && isTheQuestion(p.request, app);
      if (pass) asked++;
      const answer = pass ? cdp.send("Fetch.continueRequest", { requestId: p.requestId }) : cdp.send("Fetch.failRequest", { requestId: p.requestId, errorReason: "BlockedByClient" });
      answer.catch(() => {});
    });
    await cdp.send("Network.enable");
    // A service worker would fetch outside the tab, past the rule above.
    await cdp.send("Network.setBypassServiceWorker", { bypass: true });
    await cdp.send("Fetch.enable", { patterns: [{ urlPattern: "*/api/*" }] });
    await cdp.send("Page.enable");
    await cdp.send("Runtime.enable");
    await cdp.send("Page.navigate", { url: `${app}/` });
    await until("the app's page", () => evaluateIn(cdp, `location.origin === ${JSON.stringify(app)} && document.readyState === "complete"`).catch(() => false), { timeoutMs: 60_000 });
    return verdict(await evaluateIn(cdp, ASK));
  } finally {
    await close();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { values: a } = parseArgs({ options: { chrome: { type: "string", default: CHROME_DEFAULT } } });
  ask({ chromePath: a.chrome }).then(
    ({ admitted, line }) => {
      console.log(line);
      process.exitCode = admitted ? 0 : 1;
    },
    (e) => {
      console.error(`Admitted: ${saidOf(e)}`);
      process.exitCode = 1;
    },
  );
}
