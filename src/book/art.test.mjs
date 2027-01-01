import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { Resvg } from "@resvg/resvg-js";
import { describe, expect, it } from "vitest";
import { BANNED } from "../../ci/content-rules.mjs";
import { addTradingDays } from "./trading-days.mjs";
import { COLORS, closeWords, closedKey, entryShort, latestDay, math, outsideScore, per, positions, priceWords, scoreSvg, scoreWords, shareSvg, stats, structure, tileFigure, tradeSvg } from "./art.mjs";
import { ENGINE_DAY, HEADLINE, SCORED, TITLE, how, methodLine } from "./words.mjs";

// Invented rows and figures. This repository is public and a row is public only once it is due, so no ticker or
// figure here is copied from the ledger.
const near = { near: ["2027-02-01", 66], mid: ["2027-04-01", 71], far: ["2027-07-01", 74] };
const entry = (t, over = {}) => ({ date: "2027-01-04", t, event: "entry", kind: "bull call", lo: 60, hi: 70, exp: "2027-09-17", unit: 4.5, analysis: "2027-01-04", ...near, ...over });
const close = (t, over = {}) => ({ date: "2027-01-11", t, event: "exit", kind: "bull call", in: 4.5, out: 5.85, result: 1.35, pctOfRisk: 30, entered: "2027-01-04", ...over });
const point = (date, over = {}) => ({ date, per100: -2.6, spx: 3.1, trades: 9, up: 2, down: 3, open: 4, before: 6, ...over });
const series = [point("2027-01-08", { per100: 0.4 }), point("2027-01-11")];

describe("the score's words", () => {
  it("says both figures at one day's close, and the tally", () => {
    const w = scoreWords({ opened: "2026-12-02", score: series });
    expect(w.stamp).toBe("Since Dec 2 · at Mon Jan 11’s close");
    expect([w.head, w.bench]).toEqual(["−$2.60", "+$3.10"]);
    expect(w.tally).toEqual(["9 trades", "2 won", "3 lost", "4 open"]);
  });

  it("names a flat close, says one trade, and a day with nothing closed", () => {
    expect(scoreWords({ opened: "2026-12-02", score: [point("2027-01-11", { up: 1, down: 0, open: 2, trades: 4 })] }).tally).toContain("1 flat");
    expect(scoreWords({ opened: "2026-12-02", score: [point("2027-01-11", { up: 0, down: 0, open: 1, trades: 1, per100: 0 })] })).toMatchObject({ head: "$0.00", tally: ["1 trade", "all still open"] });
    expect(scoreWords({ opened: "2026-12-02", score: [] })).toBeNull();
  });
});

describe("open positions and closes, from the rows", () => {
  const rows = [
    entry("AAA"),
    entry("AAA", { kind: "shares", lo: undefined, hi: undefined, exp: undefined, unit: 40 }),
    entry("BBB"),
    { date: "2027-01-04", t: "OLD", event: "exit", carriedIn: true },
    close("AAA"),
    { ...entry("BBB", { date: "2027-01-12", lo: 65, hi: 75, unit: 3.9 }), event: "roll", out: 2, in: 4.5, result: -2.5, entered: "2027-01-04" },
  ];

  it("keeps shares and options in one stock apart, closes what an exit closed, and rolls in place", () => {
    const { open, closed } = positions(rows);
    expect(open.map((p) => `${p.row.t} ${p.row.kind} ${p.since}`)).toEqual(["BBB bull call 2027-01-12", "AAA shares 2027-01-04"]);
    expect(closed.map((c) => `${c.t} ${c.rolled ? "rolled" : "closed"} ${c.carried ? "before" : "in"}`)).toEqual(["BBB rolled in", "AAA closed in", "OLD closed before"]);
    expect(closed.map(tileFigure)).toEqual(["−$2.50", "+30%", "not recorded"]);
  });

  it("keeps a position whose rest is still open, and gives no percentage to a sale with no known risk", () => {
    const { open, closed } = positions([entry("AAA"), close("AAA", { rest: true }), close("CCC", { kind: undefined, paid: false, in: 2, out: 1, result: 1, pctOfRisk: 50 })]);
    expect(open).toHaveLength(1);
    expect(tileFigure(closed.find((c) => c.t === "CCC"))).toBe("+$1.00");
  });

  it("shows a changed position as it now stands, with no maximum, breakeven or chart read off its new cost", () => {
    const [held] = positions([entry("AAA"), { ...entry("AAA", { date: "2027-01-12", unit: 11, lo: 62 }), event: "adjust", in: 4.5, entered: "2027-01-04" }]).open;
    expect(held.since).toBe("2027-01-04");
    expect(stats(held.row)).toBeNull();
    expect(math(held.row)).toBeNull();
    expect(tradeSvg(held.row)).toBe("");
    expect(priceWords(held.row)).toBe("Changed: it now stands at $11 a unit, before $4.50.");
  });

  it("takes the newest day, the later row of it first", () => {
    expect(latestDay(rows)).toMatchObject({ day: "2027-01-12", rows: [{ t: "BBB" }] });
    expect(latestDay([entry("AAA"), entry("BBB")]).rows.map((r) => r.t)).toEqual(["BBB", "AAA"]);
  });
});

describe("a trade's words", () => {
  const said = (row) => closeWords(positions([row]).closed[0]);

  it("says a close of a debit and of a credit, and the exit order", () => {
    expect(said(close("AAA", { reason: "target" }))).toBe("Paid $4.50, sold for $5.85. Held 7 days. Closed by the exit order set on day one.");
    expect(said(close("AAA", { kind: "bull put", in: 3, out: 1, result: 2, entered: "2027-01-11" }))).toBe("Received $3, bought back for $1. Held less than a day.");
  });

  it("says a close that cost money to leave, and one with no result, and never when it was opened", () => {
    expect(said(close("AAA", { received: false, in: 2, out: 0.5, result: -2.5 }))).toBe("Paid $0.50 to close, on top of $2 at entry. Held 7 days.");
    expect(said({ date: "2027-01-11", t: "OLD", event: "exit", carriedIn: true })).toBe("Closed. Result not recorded.");
    expect(said({ date: "2027-01-11", t: "OLD", event: "exit", carriedIn: true, out: 2 })).toBe("Closed for $2. Result not recorded.");
  });

  it("says the key under the tiles only where a tile is dashed", () => {
    const carried = positions([{ date: "2027-01-04", t: "OLD", event: "exit", carriedIn: true }]).closed;
    expect(closedKey("2026-12-02", carried)).toBe("% is of the money at risk; $ is one unit. Dashed: 1 trade opened before Dec 2, when the score starts; 1 has no recorded result.");
    expect(closedKey("2026-12-02", positions([close("AAA")]).closed)).toBe("% is of the money at risk; $ is one unit.");
  });

  // Trades closed from before the record: two lost, one gained, one with no result.
  const older = (t, result, over = {}) => ({ date: "2027-01-04", t, event: "exit", carriedIn: true, ...(result == null ? {} : { in: 4, out: 4 + result, result, entered: "2026-11-16" }), ...over });
  const OLDER = [older("AAA", -2), older("BBB", -1), older("CCC", 1), older("DDD")];
  const dashed = (n) => `% is of the money at risk; $ is one unit. Dashed: ${n} trades opened before Dec 2, when the score starts`;

  it("counts the dashed tiles themselves: how many lost, and how many have no recorded result", () => {
    expect(closedKey("2026-12-02", positions(OLDER).closed)).toBe(`${dashed(4)}; 2 of them lost, 1 has no recorded result.`);
    expect(closedKey("2026-12-02", positions([older("CCC", 1), older("EEE", 2)]).closed)).toBe(`${dashed(2)}; none of them lost.`);
    // With no result recorded at all, nothing is said of losses.
    expect(closedKey("2026-12-02", positions([older("DDD"), older("EEE")]).closed)).toBe(`${dashed(2)}; 2 have no recorded result.`);
    // A roll's closed half is one of them too.
    const roll = { ...entry("FFF"), event: "roll", out: 2, in: 4.5, result: -2.5, outCarriedIn: true };
    expect(closedKey("2026-12-02", positions([...OLDER, roll]).closed)).toBe(`${dashed(5)}; 3 of them lost, 1 has no recorded result.`);
    // A close on a day the score has not reached yet is a tile, and so counted.
    expect(closedKey("2026-12-02", positions([...OLDER, older("GGG", -3, { date: "2027-01-12" })]).closed)).toBe(`${dashed(5)}; 3 of them lost, 1 has no recorded result.`);
  });

  it("marks closed shares as not scored, and never counts them among the older trades", () => {
    const shares = { kind: "shares", lo: undefined, hi: undefined };
    const both = positions([...OLDER, older("EEE", -30, shares), close("FFF", shares)]).closed;
    expect(both.filter(outsideScore).map((c) => c.t).sort()).toEqual(["AAA", "BBB", "CCC", "DDD", "EEE", "FFF"]);
    expect(closedKey("2026-12-02", both)).toBe(`${dashed(4)}; 2 of them lost, 1 has no recorded result. Dashed too: shares, which are not scored.`);
    expect(closedKey("2026-12-02", positions([close("FFF", shares)]).closed)).toBe("% is of the money at risk; $ is one unit. Dashed: shares, which are listed and not scored.");
    expect(positions([close("GGG")]).closed.filter(outsideScore)).toEqual([]);
  });

  it("gives a closed share trade's dollars a share, and an option trade's a unit", () => {
    const [shares] = positions([close("FFF", { kind: "shares", lo: undefined, hi: undefined })]).closed;
    expect(per(shares)).toBe("a share");
    expect(per(positions([close("GGG")]).closed[0])).toBe("a unit");
    for (const file of ["BookLive", "BookTrade"]) {
      const source = readFileSync(new URL(`../components/book/${file}.astro`, import.meta.url), "utf8");
      expect(source, file).toMatch(/\{per\(c(losed)?\)\}/);
    }
  });

  it("tells the story in one sentence, in the heading, the tab title and the chart's spoken label", () => {
    expect(HEADLINE).toBe("TwiceOver’s AI trades a real options portfolio. Every trade is public.");
    expect(TITLE).toBe(HEADLINE); // the headline names TwiceOver already
    expect(scoreSvg(series)).toContain('aria-label="The TwiceOver portfolio per $100 risked against the S&amp;P 500, same money and days.');
  });

  it("says wherever it explains the score that shares are listed and not scored", () => {
    for (const sameDay of [true, false]) expect(how(sameDay)[2][1]).toContain("every options trade since Dec 2, open ones at that day’s prices. Shares are listed, not scored.");
    expect(SCORED).toBe("Options trades only. Shares are listed, not scored.");
    expect(readFileSync(new URL("../components/book/BookLive.astro", import.meta.url), "utf8")).toContain('<p class="bk-unit">{SCORED}</p>');
  });

  it("gives an open trade its figures, from the tested spread maths", () => {
    expect(stats(entry("AAA"))).toEqual([["Paid", "$4.50"], ["Max gain", "$5.50"], ["Max loss", "$4.50"]]);
    expect(entryShort(entry("AAA", { kind: "bull put", unit: 3 }))).toBe("$3 credit");
    expect(stats(entry("AAA", { byHand: true, kind: "shares", unit: 40 }))).toEqual([["Paid", "$40"]]);
    expect(structure(entry("AAA"))).toBe("60/70 bull call spread · Sep ’27");
    expect(structure({ kind: undefined })).toBe("Options");
  });
});

/** Every label of a drawing as the box its ink takes, measured in the site's own typeface. */
const inkWidth = new Map();
function labels(svg) {
  const font = { fontFiles: ["400", "600"].map((w) => fileURLToPath(new URL(`../../scripts/og-fonts/source-sans-3-${w}.ttf`, import.meta.url))), loadSystemFonts: false, defaultFontFamily: "Source Sans 3" };
  return [...svg.matchAll(/<text ([^>]*)>([^<]*)<\/text>/g)].map(([, attrs, text]) => {
    const at = (name) => attrs.match(new RegExp(`(?:^| )${name}="([^"]*)"`))?.[1];
    const x = +at("x"), y = +at("y"), size = +at("font-size"), weight = at("font-weight") ? 600 : 400;
    const key = `${weight} ${text}`;
    if (!inkWidth.has(key)) {
      const one = `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="200"><text x="0" y="100" font-family="Source Sans 3" font-size="100" font-weight="${weight}">${text}</text></svg>`;
      inkWidth.set(key, new Resvg(one, { font }).getBBox().width / 100);
    }
    const width = inkWidth.get(key) * size, left = at("text-anchor") === "middle" ? x - width / 2 : x;
    return { text, left, right: left + width, top: y - size * 0.7, bottom: y + size * 0.1 };
  });
}

describe("the drawings", () => {
  const all = () => [scoreSvg(series), tradeSvg(entry("AAA", { exit: { op: "<", level: 52 } })), shareSvg({ opened: "2026-12-02", score: series })].join(" ");

  it("says its figures to a screen reader, and draws nothing without them", () => {
    expect(scoreSvg(series)).toContain("Jan 11: the AI down $2.60, S&amp;P 500 up $3.10");
    expect(tradeSvg(entry("AAA"))).toContain("breakeven $64.50");
    expect(tradeSvg(entry("AAA", { near: undefined }))).toBe("");
  });

  it("ends our projection at 3 months, for a row that holds a 6-month price and for one that does not", () => {
    const drawn = tradeSvg(entry("AAA"));
    expect.soft(drawn).toBe(tradeSvg(entry("AAA", { far: undefined })));
    expect.soft(drawn).toContain("Apr 1");
    expect.soft(drawn).not.toMatch(/Jul 1|\$74/);
    expect(scoreSvg([])).toBe("");
    expect(shareSvg({ opened: "2026-12-02", score: [] })).toBe("");
  });

  it("draws no chart for an add, whose price alone is not the position's breakeven", () => {
    expect(tradeSvg(entry("AAA", { event: "add" }))).toBe("");
  });

  it("prints no date or figure over another, from 3 points to 42", () => {
    // The record's own days: three weekly points, then one a trading day, with none missed or one missed.
    const days = (n, missed) => {
      const d = ["2026-12-04", "2026-12-11", "2026-12-18"];
      for (let i = 0; d.length < n; i++) d.push(addTradingDays(d.at(-1), i === missed ? 2 : 1));
      return d;
    };
    const shapes = [(i) => [-14 + (i % 7) * 4, 3 - (i % 4)], (i) => [i * 0.8 - 6, i * 0.5], (i) => [-i * 0.7, 2 - i * 0.1], () => [0, 0]];
    const found = [];
    for (let n = 3; n <= 42; n++) {
      for (const missed of [-1, 0, 1, 2, 3, 4]) {
        shapes.forEach((shape, s) => {
          const drawn = labels(scoreSvg(days(n, missed).map((date, i) => ({ date, per100: shape(i)[0], spx: shape(i)[1] }))));
          expect(drawn.length).toBeGreaterThanOrEqual(7); // $0, two names, two figures, the first and last day
          drawn.forEach((a, i) => drawn.slice(i + 1).forEach((b) => {
            if (a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom) found.push(`${n} points, missed ${missed}, shape ${s}: ${a.text} over ${b.text}`);
          }));
        });
      }
    }
    expect(found).toEqual([]);
  });

  // The book's X card draws this chart too (stock-analyst-platform ai-team/growth/tools/book-art.mjs `scoreSvg`).
  // Its test draws these series at these two sizes and pins this same digest, so neither copy can change alone:
  // change both, and both pins. The accessible name is left out: each surface words its own.
  it("is the same drawing as the card's", () => {
    const days = ["2027-08-06", "2027-08-13", "2027-08-20", "2027-08-23", "2027-08-24", "2027-08-25", "2027-08-26"];
    const made = (n) => days.slice(0, n).map((date, i) => ({ date, per100: ((i * 7) % 11) - 5.25, spx: ((i * 3) % 7) - 2.5 }));
    const drawn = [{ w: 343, h: 176, fs: 12, stroke: 2.5, right: 84 }, { w: 1456, h: 400, fs: 28, stroke: 6, right: 170 }]
      .flatMap((size) => [1, 2, 5, 6, 7].map((n) => scoreSvg(made(n), size).replace(/ aria-label="[^"]*"/, "")));
    expect(createHash("sha256").update(drawn.join("\n")).digest("hex")).toBe("6ce7063411b2fed08ff1caee35429a73656f09ff2b911ceb6816ae9845eabaca");
  });

  it("carries the score's figures and day onto the share image", () => {
    const image = shareSvg({ opened: "2026-12-02", score: series });
    for (const said of ["−$2.60", "+$3.10", "Mon Jan 11", "Can an AI beat the S&amp;P 500", "with options?"]) expect(image).toContain(said);
  });

  it("uses no word the site's content gate bans, and only the tokens' colours", () => {
    const tokens = readFileSync(new URL("../../tokens/twiceover.tokens.json", import.meta.url), "utf8").toUpperCase();
    for (const re of BANNED) expect(all()).not.toMatch(re);
    for (const [name, hex] of Object.entries(COLORS)) expect.soft(tokens, name).toContain(hex.toUpperCase());
  });
});

describe("the one line about how a stock's price is made (stock-analyst-platform#4794)", () => {
  it("names a real day, and says that earlier trades keep their price", () => {
    expect(new Date(`${ENGINE_DAY}T00:00:00Z`).toISOString().slice(0, 10)).toBe(ENGINE_DAY);
    expect(methodLine("Jan 2")).toBe("Since Jan 2, our code works out a stock’s projected price from the evidence our AI judges. Earlier trades keep the price they were made on.");
  });
  it("stands once on each layout of the page", () => {
    for (const file of ["../pages/book.astro", "../components/book/BookLive.astro"]) {
      expect.soft(readFileSync(new URL(file, import.meta.url), "utf8").match(/data-book-method/g), file).toHaveLength(1);
    }
  });
});
