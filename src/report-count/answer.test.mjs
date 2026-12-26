import { describe, expect, it } from "vitest";
import { HELD } from "../../test-fixtures/report-count/held.mjs";
import { PAST_REPORTS_ADDRESS_ON, PAST_REPORTS_FIGURES_ON } from "../config.mjs";
import { answerFor } from "./answer.mjs";
import { KINDS } from "./count.mjs";
import { countStocks } from "./stocks.mjs";

/** The sentences below state moves and dates, so they read a fixed copy: the files on main take new reports. */
const STOCKS = countStocks(HELD);
const LINK = "https://twiceover.io/blog/tools/x";
const CONDOR = { stock: "JPM", price: 300, trade: "condor", breakevens: [288.5, 311.5], expiration: "2027-01-15" };
const answer = (more = {}, opts = {}) => answerFor({ ...CONDOR, ...more }, { today: "2026-12-24", link: LINK, stocks: STOCKS, ...opts });
const on = (more, opts) => answer(more, { ...opts, figures: true }).text;
const off = (more, opts) => answer(more, { ...opts, figures: false }).text;

describe("both switches", () => {
  it("are off", () => {
    expect([PAST_REPORTS_ADDRESS_ON, PAST_REPORTS_FIGURES_ON]).toEqual([false, false]);
  });

  it("the figures stay out unless asked for", () => {
    expect(answer().text).toBe(off());
  });
});

describe("with the figures", () => {
  it("the count's sentence with the breakevens in it, the dated moves, the line under it and the link", () => {
    expect(on()).toBe(
      [
        "After 1 of its last 4 reports, JPM moved further than one of your breakevens ($288.50 and $311.50) is from today's price: 0 up, 1 down. Past either one, this trade loses at expiration.",
        "13 Oct 2026: -0.9%. 14 Jul 2026: +2.5%. 14 Apr 2026: -0.8%. 13 Jan 2026: -4.2%.",
        "Each past move is laid on today's price. Options were priced differently before those reports, so this does not say how this trade would have done then. Breakevens apply at expiration.",
        LINK,
      ].join("\n"),
    );
  });

  it("one breakeven, printed back", () => {
    expect(on({ trade: "long-call", breakevens: [307] }).split("\n")[0]).toBe(
      "After 1 of its last 4 reports, JPM rose further than your breakeven ($307.00) is from today's price. Above it, this trade makes money at expiration.",
    );
  });

  it("none past: the same, printed back", () => {
    expect(on({ breakevens: [200, 400] }).split("\n")[0]).toBe(
      "After none of its last 4 reports did JPM move further than either of your breakevens ($200.00 and $400.00) is from today's price. Past either one, this trade loses at expiration.",
    );
  });

  it("carries the page's note about a date not announced", () => {
    expect(on({ stock: "DAL", price: 50, trade: "long-call", breakevens: [51] })).toContain("\nOn 22 December, Delta had not announced its next report date. Check that your options expire after that report.\n");
  });
});

describe("without the figures", () => {
  it("the breakevens and how far they are, which side loses, the report days and the link", () => {
    expect(off()).toBe(
      [
        "Your breakevens are $288.50, 3.8% below today's price, and $311.50, 3.8% above it. Past either one, this trade loses at expiration.",
        "JPM reports on 14 January, before the open. The last four JPM reports we have were on 13 Oct, 14 Jul, 14 Apr and 13 Jan 2026.",
        `See how far it moved after each one: ${LINK}`,
      ].join("\n"),
    );
  });

  it("one breakeven", () => {
    expect(off({ trade: "long-call", breakevens: [307] }).split("\n")[0]).toBe("Your breakeven is $307.00, 2.3% above today's price. Above it, this trade makes money at expiration.");
  });

  it("a date not announced, with no date", () => {
    expect(off({ stock: "DAL", price: 50, trade: "long-put", breakevens: [48] }).split("\n")[1]).toBe(
      "On 22 December, Delta had not announced its next report date. Check that your options expire after that report. The last four DAL reports we have were on 9 Oct, 10 Jul, 8 Apr and 13 Jan 2026.",
    );
  });

  it("is the same whatever the moves were, so no move and no count is in it, for any stock or kind", () => {
    const stocks = countStocks();
    const other = stocks.map((s) => ({ ...s, reports: s.reports.map((r) => ({ ...r, move: null })) }));
    for (const s of stocks) {
      for (const [trade, kind] of Object.entries(KINDS)) {
        const input = { stock: s.symbol, price: 100, trade, breakevens: kind.two ? [97, 103] : [103], expiration: "2027-03-19" };
        const real = answerFor(input, { today: "2026-12-24", link: LINK, stocks });
        expect.soft(real, `${s.symbol} ${trade}`).toEqual(answerFor(input, { today: "2026-12-24", link: LINK, stocks: other }));
        expect.soft(real.ok, `${s.symbol} ${trade}`).toBe(true);
      }
    }
  });
});

describe("without the figures, once a report may be out", () => {
  const LIST = "The last four JPM reports we have were on 13 Oct, 14 Jul, 14 Apr and 13 Jan 2026.";
  const dates = (more, today) => off({ expiration: "2027-02-19", ...more }, { today }).split("\n")[1];

  // What to check goes last: before the list, "the next one" would point at nothing (PM, 26 December).
  it.each([
    ["2027-01-14", "If it is already out, check that your options expire after the next one."],
    ["2027-01-20", "Check that your options expire after the next one."],
  ])("on %s, with the move not added: the reports we have, which one is not among them, and what to check", (today, check) => {
    expect(dates({}, today)).toBe(`${LIST} The 14 January report is not one of them yet. ${check}`);
  });

  it("with the figures, the page's two sentences as they are", () => {
    expect(on({ expiration: "2027-02-19" }, { today: "2027-01-14" })).toContain("\nThe 14 January report is not in this count yet.\nIf it is already out, check that your options expire after the next one.\n");
  });

  it("a report still waiting for its move is not listed among the last ones, and the number says how many are", () => {
    const stocks = STOCKS.map((s) => (s.symbol === "JPM" ? { ...s, next: { announced: true, date: "2027-04-13", timing: "before the open" }, reports: [{ date: "2027-01-14", move: null, pending: true }, ...s.reports.slice(0, 3)] } : s));
    expect(off({ expiration: "2027-05-21" }, { today: "2027-01-15", stocks }).split("\n")[1]).toBe(
      "JPM reports on 13 April, before the open. The last three JPM reports we have were on 13 Oct, 14 Jul and 14 Apr 2026. The 14 January report is not one of them yet.",
    );
  });

  it.each([
    ["DAL", "2027-01-06", "Delta may have reported again since 9 October. Check that your options expire after its next report."],
    ["GS", "2027-01-08", "Goldman Sachs may have reported again since 13 October. Check that your options expire after its next report."],
  ])("%s on %s, a date nobody announced", (stock, today, note) => {
    const line = dates({ stock, price: 100, trade: "long-call", breakevens: [105] }, today);
    expect.soft(line).toContain(`${note} The last four ${stock} reports we have were on `);
    expect.soft(line).not.toContain("count");
  });
});

describe("an impossible date", () => {
  it.each(["2027-13-01","2027-00-10","2027-01-00","2027-01-32","2027-02-30","2027-1-5","2027-01-15T00:00:00Z"])("%s is refused, not thrown", (expiration) => {
    for (const figures of [true, false]) {
      expect.soft(answer({ expiration }, { figures })).toEqual({ ok: false, text: "The expiration is a real date, written YYYY-MM-DD." });
    }
  });
});

describe("no count to give, with or without the figures", () => {
  it.each([
    ["too early", { expiration: "2027-01-08" }, "Your options expire on 8 January, before the move after JPM's 14 January report. There is nothing to count."],
    ["outside both", { price: 320 }, "At $320.00, JPM is already above both of your breakevens. There is nothing to count."],
    ["on one", { price: 311.5 }, "At $311.50, JPM is exactly on your breakeven. There is nothing to count."],
    ["expired", { expiration: "2026-12-01" }, "That expiration date has passed. There is nothing to count."],
  ])("%s", (_name, more, sentence) => {
    expect.soft(on(more)).toBe(`${sentence}\n${LINK}`);
    expect.soft(off(more)).toBe(`${sentence}\n${LINK}`);
  });
});

describe("what it refuses, without repeating any of it back", () => {
  const SENT = "zzzNOPEzzz";
  it.each([
    ["nothing", undefined],
    ["a list", [CONDOR]],
    ["a field too many", { ...CONDOR, [SENT]: SENT }],
    ["a field missing", { stock: "JPM", price: 300 }],
    ["a stock not covered", { ...CONDOR, stock: SENT }],
    ["a stock named like a property of every object", { ...CONDOR, stock: "__proto__" }],
    ["a kind it does not know", { ...CONDOR, trade: SENT }],
    ["a price of zero", { ...CONDOR, price: 0 }],
    ["a price as text", { ...CONDOR, price: SENT }],
    ["a price over the limit", { ...CONDOR, price: 2_000_000 }],
    ["one breakeven for a condor", { ...CONDOR, breakevens: [300] }],
    ["two breakevens for a call", { ...CONDOR, trade: "long-call" }],
    ["a breakeven as text", { ...CONDOR, breakevens: [SENT, 310] }],
    ["an impossible date", { ...CONDOR, expiration: "2027-02-30" }],
    ["a date in words", { ...CONDOR, expiration: SENT }],
  ])("%s", (_name, input) => {
    const got = answerFor(input, { today: "2026-12-24", link: LINK, stocks: STOCKS, figures: true });
    expect.soft(got.ok).toBe(false);
    expect.soft(got.text).not.toContain(SENT);
    expect.soft(got.text).not.toMatch(/__proto__|2027-02-30|2000000/);
    expect.soft(got.text.length).toBeGreaterThan(20);
  });
});

describe("what no answer holds", () => {
  it("names no price supplier and gives no instruction", () => {
    for (const s of countStocks()) {
      for (const figures of [true, false]) {
        const { text } = answerFor({ ...CONDOR, stock: s.symbol, price: 100, breakevens: [95, 105], expiration: "2027-03-19" }, { today: "2026-12-24", link: LINK, figures });
        expect.soft(text, s.symbol).not.toMatch(/tiingo|\bbuy\b|\bsell\b|\bhold\b|\bclose your\b|\bsafe\b|probab|average|would have made/i);
      }
    }
  });
});
