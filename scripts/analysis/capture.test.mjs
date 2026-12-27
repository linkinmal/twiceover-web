/**
 * The capture command and its spend stop (stock-analyst-platform#4594, ADR 1201 decision 4). No browser and no
 * network: the read is a stand-in, so what is tested is everything that decides whether money is spent.
 */
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SPEND_CAP_USD } from "../../src/analysis/config.mjs";
import { Fault } from "../../src/analysis/fault.mjs";
import { insideGit, main } from "./capture.mjs";
import { ledgerPath, mayCapture, monthSpend, readLedger } from "./ledger.mjs";

let dir;
beforeEach(() => (dir = mkdtempSync(join(tmpdir(), "capture-"))));
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const NOW = new Date("2026-12-28T15:00:00.000Z");
const read = () => vi.fn(async () => ({ url: "u", body: '{"kind":"done"}\n', page: "p", sections: {}, outlook: null, build: "b", pageError: null }));
// A stock with made-up dates, so the tests do not move when src/analysis/stocks.mjs does.
const SRC = "https://www.sec.gov/Archives/edgar/data/1/x.htm";
const stock = (more) => ({ ticker: "JPM", company: "JPMorgan Chase & Co.", next: { announced: true, date: "2027-01-14", source: SRC }, last: { date: "2026-10-13", source: SRC }, ...more });
const run = (args, opts = {}) => {
  const lines = [];
  return main(["--captures", dir, ...args], { env: {}, now: () => NOW, stocks: [stock()], log: (l) => lines.push(l), ...opts }).then(() => lines.join("\n"));
};
const attempts = () => readLedger(dir).filter((e) => e.type === "attempt");

describe("a capture", () => {
  it("is a dry run without --confirm-paid: nothing is read or counted", async () => {
    const reader = read();
    const out = await run(["--start-ledger", "--ticker", "JPM"], { read: reader });
    expect.soft(reader).not.toHaveBeenCalled();
    expect.soft(attempts()).toEqual([]);
    expect.soft(out).toContain("Dry run. JPM: $0 spent this month");
  });

  it("counts the attempt before it reads, keeps the response body and the page text, and runs once", async () => {
    let countedBeforeRead;
    const reader = vi.fn(async (o) => {
      countedBeforeRead = attempts().length;
      return { ...(await read()()), url: o.appOrigin };
    });
    await run(["--start-ledger", "--ticker", "JPM", "--confirm-paid"], { read: reader });
    expect.soft(countedBeforeRead).toBe(1);
    expect.soft(reader).toHaveBeenCalledTimes(1);
    const [at] = readdirSync(join(dir, "JPM"));
    expect.soft(readdirSync(join(dir, "JPM", at)).sort()).toEqual(["admission.ndjson", "screen.json"]);
    await expect(run(["--ticker", "JPM", "--confirm-paid"], { read: reader })).rejects.toThrow(/already attempted/);
    expect.soft(reader).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["the announced report day has come", { next: { announced: true, date: "2026-12-28", source: SRC } }, /that report is not in src\/data\/report-moves yet/],
    ["the company reported that day", { last: { date: "2026-12-28", source: SRC } }, /capture from the next day/],
  ])("spends nothing when %s", async (_name, more, why) => {
    const reader = read();
    await expect(run(["--start-ledger", "--ticker", "JPM", "--confirm-paid"], { read: reader, stocks: [stock(more)] })).rejects.toThrow(why);
    expect.soft(reader).not.toHaveBeenCalled();
    expect.soft(attempts()).toEqual([]);
  });

  it("counts a failed read too: the money may have been spent", async () => {
    const reader = vi.fn(async () => {
      throw new Fault("the analysis request answered 500");
    });
    await expect(run(["--start-ledger", "--ticker", "JPM", "--confirm-paid"], { read: reader })).rejects.toThrow(/500/);
    expect.soft(attempts()).toHaveLength(1);
    expect.soft(readLedger(dir).at(-1)).toMatchObject({ type: "result", ok: false, error: "the analysis request answered 500" });
    expect.soft(existsSync(join(dir, "ledger.lock"))).toBe(false);
  });

  // Security's C1 (stock-analyst-platform#4766): the log and the ledger are public.
  describe("puts no captured text into the log or the ledger", () => {
    const paid = ["--start-ledger", "--ticker", "JPM", "--confirm-paid"];
    const ledger = () => readFileSync(ledgerPath(dir), "utf8");
    const kept = (name) => readFileSync(join(dir, "JPM", readdirSync(join(dir, "JPM"))[0], name), "utf8");

    it.each([
      ["the app turns it away, with the answer", new Fault("the analysis request answered 403", "SECRET"), /answered 403\. What came instead is in .*failed\.txt$/],
      ["any other error quotes it", new SyntaxError("Unexpected token 'S', \"SECRET\" is not valid JSON"), /^SyntaxError at capture\.test\.mjs:\d+\. What came instead is in /],
    ])("when %s: it is kept beside the raw captures", async (_name, error, why) => {
      const failed = await run(paid, { read: async () => { throw error; } }).catch((e) => e);
      expect.soft(failed.message).toMatch(why);
      expect.soft(failed.message + ledger()).not.toContain("SECRET");
      expect.soft(kept("failed.txt")).toContain("SECRET");
    });

    it("when the page threw while it was read: the capture is kept, and so is what the page said", async () => {
      const pageError = new Fault("the page threw an error while it was read", "SECRET");
      const out = await run(paid, { read: async () => ({ ...(await read()()), pageError }) });
      expect.soft(out).toContain("the page text is incomplete (the page threw an error while it was read)");
      expect.soft(readLedger(dir).at(-1)).toMatchObject({ ok: false, error: "the page threw an error while it was read" });
      expect.soft(out + ledger()).not.toContain("SECRET");
      expect.soft(JSON.parse(kept("screen.json"))).toMatchObject({ pageError: pageError.message, pageErrorDetail: "SECRET" });
    });
  });

  it.each([["CI"], ["GITHUB_ACTIONS"], ["WORKERS_CI"], ["CF_PAGES"]])("never runs where %s is set", async (name) => {
    const reader = read();
    await expect(run(["--start-ledger", "--ticker", "JPM", "--confirm-paid"], { read: reader, env: { [name]: "true" } })).rejects.toThrow(/never run from a build/);
    expect(reader).not.toHaveBeenCalled();
  });

  it("never writes a raw capture inside a git work tree", async () => {
    mkdirSync(join(dir, ".git"));
    await expect(run(["--ticker", "JPM"])).rejects.toThrow(/never enter git/);
    expect(insideGit(join(dir, "deeper", "still"))).toBe(true);
  });

  it.each([
    ["a stock that is not on the list", ["--ticker", "TSLA"], /not one of the stocks/],
    ["a missing ledger, rather than start a fresh count", ["--ticker", "JPM"], /no spend ledger/],
  ])("refuses %s", async (_name, args, why) => {
    await expect(run(args, { read: read() })).rejects.toThrow(why);
  });

  it("refuses a ledger with a line it cannot read, and a second capture while one is running", async () => {
    await run(["--start-ledger"]);
    writeFileSync(join(dir, "ledger.lock"), "");
    await expect(run(["--ticker", "JPM", "--confirm-paid"], { read: read() })).rejects.toThrow(/another capture is running/);
    rmSync(join(dir, "ledger.lock"));
    appendFileSync(ledgerPath(dir), '{"type":"atte');
    await expect(run(["--ticker", "JPM", "--confirm-paid"], { read: read() })).rejects.toThrow(/does not parse/);
  });
});

describe("the monthly cap", () => {
  const start = { type: "start", at: "2026-12-01T00:00:00Z" };
  const attempt = (ticker, at = "2026-12-20T00:00:00Z") => ({ type: "attempt", ticker, at });
  const priced = (usd) => ({ type: "price", usd, at: "2026-12-20T00:00:00Z" });

  it("lets two captures run to measure the price, then waits for it", () => {
    expect.soft(mayCapture([start, attempt("JPM")], "NFLX", NOW).ok).toBe(true);
    expect.soft(mayCapture([start, attempt("JPM"), attempt("NFLX")], "BAC", NOW)).toMatchObject({ ok: false, reason: expect.stringContaining("no price is recorded") });
    expect.soft(mayCapture([start, attempt("JPM"), attempt("NFLX"), priced(0.3)], "BAC", NOW).ok).toBe(true);
  });

  it("skips the capture that would pass the cap, and counts each month on its own", () => {
    const month = [start, priced(0.5), ...Array.from({ length: 29 }, (_, i) => attempt(`T${i}`))];
    expect.soft(monthSpend(month, NOW)).toEqual({ attempts: 29, price: 0.5, usd: 14.5 });
    expect.soft(mayCapture(month, "JPM", NOW)).toMatchObject({ ok: true, after: SPEND_CAP_USD });
    const full = [...month, attempt("T29")];
    expect.soft(mayCapture(full, "JPM", NOW)).toMatchObject({ ok: false, reason: expect.stringContaining("would pass the $15 cap") });
    // A retake is not a way past it.
    expect.soft(mayCapture(full, "JPM", NOW, { retake: true }).ok).toBe(false);
    expect.soft(mayCapture(full, "JPM", new Date("2027-01-02T00:00:00Z")).ok).toBe(true);
  });

  it("records a measured price and says what fits, and refuses a price that is not one", async () => {
    const out = await run(["--start-ledger", "--record-price", "0.4"]);
    expect.soft(out).toContain("8 pages refreshed weekly (of 10)");
    await expect(run(["--record-price", "0"])).rejects.toThrow(/dollars per capture/);
    await expect(run(["--record-price", "abc"])).rejects.toThrow(/dollars per capture/);
    expect.soft(readFileSync(ledgerPath(dir), "utf8").match(/"price"/g)).toHaveLength(1);
  });
});
