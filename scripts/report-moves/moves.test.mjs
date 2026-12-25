/**
 * The price sum and its command (stock-analyst-platform#4766). Every price and key here is made up; no network. The
 * worked figures are those of stock-analyst-platform's tools/market-data/market-data.test.mjs, so the two copies of the
 * sum are held to the same answers. The rules on what may be printed are Security's K1.
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { STOCKS } from "../../src/analysis/stocks.mjs";
import { COVERED } from "../../src/report-count/covered.mjs";
import { wholeData } from "../../test-fixtures/report-count/whole.mjs";
import { held, main as findMain } from "./find.mjs";
import { answersFor, main } from "./moves.mjs";

const dir = mkdtempSync(join(tmpdir(), "moves-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const TOKEN = "tok-made-up-93817";
/** 18 December 2026, 20:00 in New York: that day's closes are final. */
const EVENING = new Date("2026-12-19T01:00:00Z");
const bar = (day, close, splitFactor = 1, more = {}) => ({ date: `${day}T00:00:00.000Z`, close, splitFactor, adjClose: 7, ...more });
const rep = (date, when = "amc", t = "WFC") => ({ t, date, when });

// 1 to 8 December 2026, without the weekend. WFC is missing the 8th.
const CAL = ["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-07", "2026-12-08"];
const WFC = { "2026-12-01": 81.37, "2026-12-02": 85.4385, "2026-12-03": 80.1, "2026-12-04": 90.77, "2026-12-07": 77.1545 };
const SPY = CAL.map((d) => bar(d, 611.19));
const market = (list = Object.entries(WFC).map(([d, p]) => bar(d, p)), spy = SPY) => (url) => Response.json(url.includes("/SPY/") ? spy : list);

async function ask(rows, { vendor = market(), now = EVENING, token = TOKEN } = {}) {
  const calls = [];
  const answers = await answersFor(rows, { token, now, fetch: async (url, init) => (calls.push({ url, init }), vendor(url)) });
  return { answers, calls };
}
const one = async (row, o) => (await ask([row], o)).answers[0];
const pct = async (row, o) => (await one(row, o)).rows?.[0].pct;
/** WFC's own bars, for the report after the close of 1 December. */
const after = (...list) => one(rep("2026-12-01"), { vendor: market(list) });
const two = async (from, to) => (await after(from, to)).rows?.[0].pct;

describe("the move, worked by hand", () => {
  it("is measured after the close, before the open and over a weekend", async () => {
    // amc 1 Dec: 85.4385 / 81.37 = +5.0%. bmo 2 Dec: the same two sessions. amc Fri 4 Dec: Mon 77.1545 / 90.77 = -15.0%.
    expect.soft(await one(rep("2026-12-01"))).toEqual({ ok: true, kind: "past-moves", rows: [{ t: "WFC", date: "2026-12-01", when: "amc", pct: 5 }], rehearsal: false });
    expect.soft(await pct(rep("2026-12-02", "bmo"))).toBe(5);
    expect.soft(await pct(rep("2026-12-04"))).toBe(-15);
  });

  it("steps over a market holiday, and a report dated on one is refused", async () => {
    // 2 December closed: neither has a bar. amc 1 Dec and bmo 3 Dec are both 80.1 / 81.37 = -1.6%.
    const open = (d) => d !== "2026-12-02";
    const vendor = market(Object.keys(WFC).filter(open).map((d) => bar(d, WFC[d])), CAL.filter(open).map((d) => bar(d, 611.19)));
    for (const [date, when] of [["2026-12-01", "amc"], ["2026-12-03", "bmo"]]) expect.soft(await pct(rep(date, when), { vendor })).toBe(-1.6);
    expect.soft((await one(rep("2026-12-02"), { vendor })).why).toBe("WFC 2026-12-02: not a session");
  });

  it("takes out a split between the two closes, and does not add back a dividend", async () => {
    // 3-for-1: 101 x 3 / 300 = +1.0%, where the closes as traded read -66.3%. 1-for-4: 38 x 0.25 / 10 = -5.0%.
    expect.soft(await two(bar("2026-12-01", 300), bar("2026-12-02", 101, 3))).toBe(1);
    expect.soft(await two(bar("2026-12-01", 10), bar("2026-12-02", 38, 0.25))).toBe(-5);
    expect.soft(await two(bar("2026-12-01", 100), bar("2026-12-02", 98, 1, { divCash: 2 }))).toBe(-2);
  });

  it("rounds as the app does: a half away from zero, and each close to the cent on today's share basis", async () => {
    // 200.50 / 200 and 199.50 / 200 are a quarter of one per cent either way.
    expect.soft([await two(bar("2026-12-01", 200), bar("2026-12-02", 200.5)), await two(bar("2026-12-01", 200), bar("2026-12-02", 199.5))]).toEqual([0.3, -0.3]);
    const pair = [bar("2026-12-01", 100.14), bar("2026-12-02", 100.19)];
    expect.soft(await two(...pair)).toBe(0); // +0.0499%
    // A 10-for-1 on 8 December puts them at 10.014 and 10.019: 10.01 and 10.02 to the cent, +0.1%.
    const { answers, calls } = await ask([rep("2026-12-01")], { vendor: market([...pair, bar("2026-12-08", 10.02, 10)]) });
    expect.soft(answers[0].rows[0].pct).toBe(0.1);
    expect.soft(calls.map((c) => c.url)).toEqual(["SPY", "WFC"].map((t) => `https://api.tiingo.com/tiingo/daily/${t}/prices?startDate=2026-11-21&endDate=2026-12-18`));
  });

  it("is refused for a split the prices do not show, anywhere in the window, and for a close too small to measure", async () => {
    const flat = bar("2026-12-01", 100);
    expect.soft((await after(flat, bar("2026-12-02", 101, 3))).why).toBe("WFC: the split on 2026-12-02 does not match the prices");
    expect.soft((await after(flat, bar("2026-12-02", 101), bar("2026-12-03", 101, 0.5))).why).toMatch(/the split on 2026-12-03/);
    expect.soft((await after(bar("2026-12-01", 0.004), bar("2026-12-02", 0.004))).why).toMatch(/under half a cent/);
  });

  it("is refused for a closed day, a missing bar and a close that is not final", async () => {
    const at = (day, time) => ({ now: new Date(`${day}T${time}:00-05:00`) });
    expect.soft((await one(rep("2026-12-05"))).why).toBe("WFC 2026-12-05: not a session");
    expect.soft((await one(rep("2026-12-07"))).why).toBe("WFC 2026-12-07: no close for 2026-12-08");
    expect.soft((await one(rep("2026-12-01", "bmo"))).why).toMatch(/no session before it/);
    expect.soft((await one(rep("2026-12-21"))).why).toMatch(/that close is not final/);
    expect.soft((await one(rep("2026-12-04"), at("2026-12-07", "19:59"))).why).toMatch(/the close after it is not final/);
    expect.soft(await pct(rep("2026-12-04"), at("2026-12-07", "20:00"))).toBe(-15);
    expect.soft((await one(rep("2026-12-04", "bmo"), at("2026-12-04", "19:59"))).why).toMatch(/not final/);
  });
});

describe("the reader of prices", () => {
  it("sends the key in the Authorization header and nowhere else, and follows no redirect", async () => {
    const { calls } = await ask([rep("2026-12-01")], { token: `${TOKEN}\n` });
    for (const { url, init } of calls) {
      expect.soft(init.headers).toEqual({ Authorization: `Token ${TOKEN}` });
      expect.soft(init.redirect).toBe("error");
      expect.soft(url).not.toContain(TOKEN);
    }
  });

  it("lets no price, vendor text or key out, whatever the vendor does", async () => {
    const body = `quota for ${TOKEN}: last 611.19`;
    const bad = [
      market(),
      market([]),
      market([bar("2026-12-01", 81.37), bar("2026-12-01", 81.37)]),
      market([bar("2026-12-01", "81.37")]),
      market([{ date: body }]),
      () => new Response(body, { status: 429 }),
      () => new Response(body),
      () => {
        throw new Error(`Headers.append: "Token ${TOKEN}" 611.19`);
      },
      // An error nobody foresaw, past the reader: its type and place, never its message.
      () => ({ ok: true, json: async () => [{ get date() { throw new TypeError(body); } }] }),
    ];
    for (const vendor of bad) {
      const lines = [];
      writeFileSync(join(dir, "found.json"), JSON.stringify({ rows: [rep("2026-12-01"), rep("2026-12-04", "amc", "MS")] }));
      await main([join(dir, "found.json"), join(dir, "answers.json")], { env: { TIINGO_API_TOKEN: TOKEN }, now: EVENING, fetch: async (url) => vendor(url), log: (l) => lines.push(l) });
      const out = lines.join("\n") + readFileSync(join(dir, "answers.json"), "utf8");
      for (const secret of [TOKEN, "quota", "611.19", ...Object.values(WFC).map(String)]) expect.soft(out).not.toContain(secret);
    }
    const [unforeseen] = (await ask([rep("2026-12-01")], { vendor: bad.at(-1) })).answers;
    expect.soft(unforeseen.why).toMatch(/^unexpected TypeError at [\w.-]+\.mjs:\d+$/);
  });

  it.each([
    ["a refused request", () => new Response("no", { status: 403 }), "Tiingo answered HTTP 403 for SPY"],
    ["no answer at all", () => { throw new Error("x"); }, "Tiingo could not be reached for SPY"],
    ["a page in place of an answer", () => new Response("<html>"), "Tiingo's answer for SPY is not JSON"],
    ["no bars", () => Response.json([]), "Tiingo has no bars for SPY in that window"],
    ["one day twice", market([bar("2026-12-01", 5), bar("2026-12-01", 5)]), "Tiingo sent 2026-12-01 twice for WFC"],
    ...[{ close: undefined }, { close: 0 }, { splitFactor: undefined }, { splitFactor: 0 }, { splitFactor: "1" }, { date: "2026-13-02" }].map((change) => [
      `a bar with ${JSON.stringify(change)}`,
      market([bar("2026-12-01", 100), { ...bar("2026-12-02", 101), ...change }]),
      "Tiingo sent a bar for WFC with no usable date, close or split factor",
    ]),
  ])("words %s itself", async (_name, vendor, why) => {
    expect(await one(rep("2026-12-01"), { vendor })).toEqual({ ok: false, why });
  });
});

describe("the list it is asked", () => {
  it("is asked one report at a time, so one with no close holds back none of the others", async () => {
    const vendor = (url) => (url.includes("/MS/") ? Response.json([bar("2026-12-01", 100)]) : market()(url));
    const { answers } = await ask([rep("2026-12-01"), rep("2026-12-01", "amc", "MS"), rep("2026-12-01", "amc", "JPM")], { vendor });
    expect.soft(answers.map((a) => a.ok)).toEqual([true, false, true]);
    expect.soft(answers[1].why).toBe("MS 2026-12-01: no close for 2026-12-02");
  });

  it.each([
    ["two reports of one stock, which could be a run of its daily moves", [rep("2026-12-01"), rep("2026-12-04")]],
    ["a stock not covered here", [rep("2026-12-01", "amc", "SPY")]],
    ["an address for a ticker", [rep("2026-12-01", "amc", "A/../SPY")]],
    ["a day that is none", [rep("2026-02-30")]],
    ["a side that is none", [rep("2026-12-01", "noon")]],
    ["nothing in a row's place", [null]],
    ["no list", undefined],
  ])("is refused whole, before any request, with %s", async (_name, rows) => {
    await expect(ask(rows, { vendor: () => expect.unreachable() })).rejects.toThrow(/^the found reports are not in the form/);
  });

  it("is not asked without a key", async () => {
    for (const token of ["", " \n", undefined]) {
      await expect(answersFor([rep("2026-12-01")], { token, now: EVENING, fetch: () => expect.unreachable() })).rejects.toThrow("TIINGO_API_TOKEN is not set");
    }
  });
});

describe("a recheck", () => {
  const data = wholeData();
  const NEWEST = Object.fromEntries(Object.entries(data.reports).map(([t, e]) => [t, e.reports[0]]));
  /** Every stock gives its newest report the move that is held, 1.5%, but for the ones named here. */
  const vendor = (other = {}) => (url) => {
    const t = /daily\/([A-Z]+)\//.exec(url)[1];
    const [from, to] = [/startDate=(\S{10})/, /endDate=(\S{10})/].map((re) => re.exec(url)[1]);
    const days = [];
    for (let d = Date.parse(from); d <= Date.parse(to); d += 86_400_000) if (![0, 6].includes(new Date(d).getUTCDay())) days.push(new Date(d).toISOString().slice(0, 10));
    if (t === "SPY") return Response.json(days.map((d) => bar(d, 600)));
    const { date, timing } = NEWEST[t];
    const moved = (d) => (timing === "before the open" ? d >= date : d > date);
    return Response.json(days.map((d) => bar(d, moved(d) ? (other[t] ?? 101.5) : 100)));
  };
  const recheck = async (fetch) => {
    const lines = [];
    const [found, answers] = [join(dir, "held.json"), join(dir, "none.json")];
    writeFileSync(found, JSON.stringify(held(data)));
    const ok = await main([found, answers], { env: { TIINGO_API_TOKEN: TOKEN, RECHECK: "true" }, now: EVENING, fetch, log: (l) => lines.push(l) });
    expect.soft(existsSync(answers), "it writes nothing").toBe(false);
    return { ok, lines: lines.filter((l) => !l.startsWith("Answered")) };
  };

  it("asks for every stock's newest move that is held, and passes when each comes out the same", async () => {
    expect.soft(held(data).rows).toHaveLength(Object.keys(COVERED).length);
    expect.soft(held(data).rows.every((r) => r.date === NEWEST[r.t].date && r.pct === 1.5)).toBe(true);
    expect.soft(await recheck(async (url) => vendor()(url))).toEqual({ ok: true, lines: ["31 of 31 moves agree."] });
  });

  it("goes red on one that differs by a tenth, or is not answered, and prints percentages only", async () => {
    const { ok, lines } = await recheck(async (url) => (url.includes("/C/") ? new Response("quota", { status: 429 }) : vendor({ AAPL: 101.6 })(url)));
    expect.soft(ok).toBe(false);
    expect.soft(lines).toEqual([
      "REFUSED: Tiingo answered HTTP 429 for C",
      `DIFFERS: C ${NEWEST.C.date}: 1.5% is held, and asked again it is not answered`,
      `DIFFERS: AAPL ${NEWEST.AAPL.date}: 1.5% is held, and asked again it is 1.6%`,
      "29 of 31 moves agree.",
    ]);
  });

  it("passes over a report that has no move, for the one before it", () => {
    const { reports, answer } = wholeData();
    reports.C.reports[0].noClose = true;
    answer.rows = answer.rows.filter((r) => !(r.t === "C" && r.date === NEWEST.C.date) && r.t !== STOCKS[0].ticker);
    const { rows, notes } = held({ reports, answer });
    expect.soft(rows.find((r) => r.t === "C")).toMatchObject({ date: reports.C.reports[1].date, pct: -2.4 });
    expect.soft(notes).toEqual([`${STOCKS[0].ticker}: no move is held`]);
  });

  it("is what find writes when it is asked for one, without reading SEC", async () => {
    const [out, output] = [join(dir, "again.json"), join(dir, "output")];
    await findMain(["--out", out], { env: { RECHECK: "true", GITHUB_OUTPUT: output }, read: () => expect.unreachable(), log: () => {} });
    expect.soft(JSON.parse(readFileSync(out, "utf8")).rows.length).toBeGreaterThan(0);
    expect.soft(readFileSync(output, "utf8")).toBe("found=true\n");
  });
});

it("as the workflow starts it: it fails with its own words, and no more", () => {
  writeFileSync(join(dir, "found.json"), JSON.stringify({ rows: [rep("2026-12-01")] }));
  const r = spawnSync(process.execPath, [join(process.cwd(), "scripts/report-moves/moves.mjs"), "found.json", "a.json"], { cwd: dir, encoding: "utf8", env: { PATH: process.env.PATH } });
  expect([r.status, r.stdout, r.stderr]).toEqual([1, "", "Moves: TIINGO_API_TOKEN is not set\n"]);
});
