import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { BANNED } from "../../ci/content-rules.mjs";
import { COLORS, closeWords, closedKey, entryShort, latestDay, math, positions, priceWords, scoreSvg, scoreWords, shareSvg, stats, structure, tileFigure, tradeSvg } from "./art.mjs";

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

  it("says the key under the tiles with the score's count, and only where a tile is dashed", () => {
    const carried = positions([{ date: "2027-01-04", t: "OLD", event: "exit", carriedIn: true }]).closed;
    expect(closedKey("2026-12-02", carried, 15)).toBe("% is of the money at risk; $ is one unit. Dashed: 15 trades opened before Dec 2, when the score starts.");
    expect(closedKey("2026-12-02", carried, 1)).toContain("Dashed: 1 trade opened before Dec 2");
    expect(closedKey("2026-12-02", carried, 0)).toContain("Dashed: trades opened before Dec 2");
    expect(closedKey("2026-12-02", positions([close("AAA")]).closed, 6)).toBe("% is of the money at risk; $ is one unit.");
  });

  it("gives an open trade its figures, from the tested spread maths", () => {
    expect(stats(entry("AAA"))).toEqual([["Paid", "$4.50"], ["Max gain", "$5.50"], ["Max loss", "$4.50"]]);
    expect(entryShort(entry("AAA", { kind: "bull put", unit: 3 }))).toBe("$3 credit");
    expect(stats(entry("AAA", { byHand: true, kind: "shares", unit: 40 }))).toEqual([["Paid", "$40"]]);
    expect(structure(entry("AAA"))).toBe("60/70 bull call spread · Sep ’27");
    expect(structure({ kind: undefined })).toBe("Options");
  });
});

describe("the drawings", () => {
  const all = () => [scoreSvg(series), tradeSvg(entry("AAA", { exit: { op: "<", level: 52 } })), shareSvg({ opened: "2026-12-02", score: series })].join(" ");

  it("says its figures to a screen reader, and draws nothing without them", () => {
    expect(scoreSvg(series)).toContain("Jan 11: the AI down $2.60, S&amp;P 500 up $3.10");
    expect(tradeSvg(entry("AAA"))).toContain("breakeven $64.50");
    expect(tradeSvg(entry("AAA", { near: undefined }))).toBe("");
    expect(scoreSvg([])).toBe("");
    expect(shareSvg({ opened: "2026-12-02", score: [] })).toBe("");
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
