import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createServer } from "node:http";
import { saidOf } from "../../src/analysis/fault.mjs";
import { ADMISSION_PATH, CHROME_DEFAULT, evaluateIn, openBrowser, readAnalysis, refusedAnswer } from "./browser.mjs";

const fake = fileURLToPath(new URL("../../test-fixtures/analysis/fake-browser.mjs", import.meta.url));
const chrome = [CHROME_DEFAULT, "/usr/bin/google-chrome"].find((p) => existsSync(p));

let tmp;
let said;
beforeEach(() => {
  tmp = mkdtempSync(join(tmpdir(), "browser-test-"));
  vi.stubEnv("TMPDIR", tmp);
  said = vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  rmSync(tmp, { recursive: true, force: true });
});

const profiles = () => readdirSync(tmp);
/** Every process started for this test's profiles: each names its profile in its arguments. */
const processes = () => execFileSync("ps", ["-A", "-ww", "-o", "args="], { encoding: "utf8" }).split("\n").filter((l) => l.includes(tmp));

describe("closing the browser", () => {
  it("ends the children too, and deletes the profile they were writing into", async () => {
    const { close } = await openBrowser({ chromePath: fake });
    expect(profiles()).toHaveLength(1);
    expect(processes().length).toBeGreaterThan(1);
    await close();
    expect(processes()).toEqual([]);
    expect(profiles()).toEqual([]);
    expect(said).not.toHaveBeenCalled();
  });

  it("never throws over an answer already in hand: it says what it left behind", { timeout: 30_000 }, async () => {
    const { close } = await openBrowser({ chromePath: fake, chromeArgs: ["--stuck"] });
    const [name] = profiles();
    const read = async () => {
      try {
        return "the answer";
      } finally {
        await close();
      }
    };
    try {
      await expect(read()).resolves.toBe("the answer");
      expect(processes()).toEqual([]);
      expect(said).toHaveBeenCalledTimes(1);
      expect(said.mock.calls[0][0]).toContain(`profile is still at ${join(tmp, name)}`);
    } finally {
      mkdirSync(join(tmp, name, "stuck"), { recursive: true });
      chmodSync(join(tmp, name, "stuck"), 0o755);
    }
  });

  // The real one, on Linux in a pull request's own checks. Not where the site is published: no post waits on a browser.
  it.skipIf(!chrome || ["push", "schedule", "workflow_dispatch"].includes(process.env.GITHUB_EVENT_NAME))("leaves nothing of the real Chrome, five times", { timeout: 120_000 }, async () => {
    const closes = [];
    for (let i = 0; i < 5; i++) {
      const opening = Date.now();
      const { cdp, close } = await openBrowser({ chromePath: chrome });
      expect(await evaluateIn(cdp, "1 + 1")).toBe(2);
      expect(processes().length).toBeGreaterThan(1);
      const closing = Date.now();
      await close();
      closes.push(Date.now() - closing);
      console.log(`Chrome ${i + 1}: open for ${closing - opening} ms, closed in ${closes.at(-1)} ms`);
      expect(processes()).toEqual([]);
      expect(profiles()).toEqual([]);
    }
    expect(said).not.toHaveBeenCalled();
    // Far under the 10 seconds `close` may take: it saw the browser stop, and did not just run out of time.
    expect(Math.max(...closes)).toBeLessThan(5_000);
  });

  it.each(["SIGINT", "SIGTERM", "SIGHUP"])("leaves no browser running when the script is ended by %s", { timeout: 30_000 }, async (signal) => {
    const script = `import { openBrowser } from ${JSON.stringify(new URL("./browser.mjs", import.meta.url).href)};
      await openBrowser({ chromePath: ${JSON.stringify(fake)} });
      process.kill(process.pid, ${JSON.stringify(signal)});`;
    expect(spawnSync(process.execPath, ["--input-type=module", "-e", script], { timeout: 20_000 }).signal).toBe(signal);
    await expect.poll(processes, { timeout: 5_000 }).toEqual([]);
  });
});

// Security's C1 (stock-analyst-platform#4766): the log and the ledger are public.
describe("an answer that is not an analysis", () => {
  it.each([
    ["the app's own refusal, by its reason", { status: 429, body: '{"ok":false,"reason":"visitor-build-limit"}' }, "answered 429: visitor-build-limit"],
    ["the app's own refusal, by its error", { status: 400, body: '{"ok":false,"error":"invalid-ticker"}' }, "answered 400: invalid-ticker"],
    ["a challenge", { status: 403, challenged: true, body: "<html>SECRET</html>" }, "answered 403: a Cloudflare challenge"],
    ["a page", { status: 502, body: "<html>SECRET</html>" }, "answered 502: not a refusal this code knows"],
    ["a reason nobody listed", { status: 500, body: '{"reason":"SECRET","error":"SECRET"}' }, "answered 500: not a refusal this code knows"],
    ["nothing", { status: 500, body: "null" }, "answered 500: not a refusal this code knows"],
  ])("is named, and not repeated: %s", (_name, answer, said) => {
    const e = refusedAnswer(answer);
    expect.soft(e.message).toBe(`the analysis request ${said}`);
    expect.soft(e.detail, "kept for the raw capture's folder").toBe(answer.body);
  });

  it("nor is an error the page throws while it is read", async () => {
    const cdp = { send: async () => ({ exceptionDetails: { text: "Uncaught (in promise) Error: SECRET" } }) };
    const e = await evaluateIn(cdp, "1").catch((x) => x);
    expect.soft(e.message).toBe("the page threw an error while it was read");
    expect.soft(e.detail).toContain("SECRET");
  });
});

// As above, the real Chrome is for a pull request's own checks.
describe.skipIf(!chrome || ["push", "schedule", "workflow_dispatch"].includes(process.env.GITHUB_EVENT_NAME))("a whole read in the real Chrome", { timeout: 90_000 }, () => {
  /** A page that asks for its analysis, and an app that answers with `status` and `body`. */
  const readFrom = async ({ status, body, script = "" }) => {
    const app = createServer((req, res) => {
      if (req.url === ADMISSION_PATH) return res.writeHead(status, { "content-type": "application/json" }).end(body);
      res.writeHead(200, { "content-type": "text/html" }).end(`<main>SECRET</main><script>${script}; fetch(${JSON.stringify(ADMISSION_PATH)}, { method: "POST" })</script>`);
    });
    await new Promise((r) => app.listen(0, "127.0.0.1", r));
    try {
      return await readAnalysis({ appOrigin: `http://127.0.0.1:${app.address().port}`, ticker: "EXMP", chromePath: chrome, timeoutMs: 20_000 });
    } finally {
      app.closeAllConnections();
      app.close();
    }
  };

  it("a refusal leaves the answer's text out of what is said", async () => {
    const e = await readFrom({ status: 503, body: "SECRET" }).catch((x) => x);
    expect.soft(saidOf(e)).toBe("the analysis request answered 503: not a refusal this code knows");
    expect.soft(e.detail).toBe("SECRET");
  });

  it("a page that throws keeps the answer that was paid for, and leaves its own words out", async () => {
    const got = await readFrom({ status: 200, body: '{"kind":"done"}', script: "document.querySelector = () => { throw new Error('SECRET') }" });
    expect.soft(got.body).toBe('{"kind":"done"}');
    expect.soft(saidOf(got.pageError)).toBe("the page threw an error while it was read");
    expect.soft(got.pageError.detail).toContain("SECRET");
  });
});
