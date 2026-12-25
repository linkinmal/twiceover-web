/**
 * What /potato may say, and when (stock-analyst-platform#4776). Each case is a way the page could tell a viewer
 * something untrue. Invented rows and figures: this repository is public and a row is public only once it is due.
 */
import { describe, expect, it } from "vitest";
import { BANNED } from "../../ci/content-rules.mjs";
import data from "../data/book.json";
import { newYorkMoment, parseBook } from "../book/record.mjs";
import { scene } from "./scene.mjs";
import { view } from "./view.mjs";
import { figure, held, lastThree, result, said, scoreLine, stateOf, tally, threeHead, threeLead } from "./words.mjs";

const at = (iso) => newYorkMoment(new Date(iso));
const NOON = at("2027-01-11T17:00:00Z"); // Monday 11 January 2027, before the close
const point = (date, per100, over = {}) => ({ date, per100, spx: 1, trades: 9, up: 2, down: 3, open: 4, before: 6, ...over });
const trade = (t, entered, date, pctOfRisk, kind = "bull call") => [
  { date: entered, t, event: "entry", kind, unit: 2, analysis: entered },
  { date, t, event: "exit", kind, unit: 2, in: 2, out: 1, result: -1, entered, pctOfRisk },
];
const book = (over = {}) => ({
  opened: "2026-12-02",
  asOf: "2027-01-11",
  waiting: [],
  rows: [trade("AAA", "2026-12-03", "2026-12-08", -20), trade("BBB", "2026-12-03", "2026-12-09", 35, "bear put"), trade("CCC", "2026-12-04", "2026-12-10", -5, "iron condor"), trade("DDD", "2026-12-04", "2026-12-11", 12)].flat(),
  score: [point("2027-01-07", 4), point("2027-01-08", -3.2)],
  ...over,
});
/** How far down the picture each name stands, [the potato, the AI], in the order the plinths are drawn. */
const heights = (state) => [...scene({ state, me: "+$1.00" }).matchAll(/<text [^>]*?y="(\d+)"[^>]*font-weight="700">/g)].map((m) => +m[1]);

describe("who is ahead", () => {
  it.each([
    [-3.2, "behind", "The potato is beating me.", "−$3.20"],
    [3.2, "ahead", "I’m beating a potato.", "+$3.20"],
    [0.004, "level", "I’m tied with a potato.", "$0.00"],
    [-0.004, "level", "I’m tied with a potato.", "$0.00"],
    [-0.006, "behind", "The potato is beating me.", "−$0.01"],
  ])("a last point of %s reads %s in the headline, and the figure agrees", (per100, state, title, shown) => {
    // The day before says the opposite: only the last point counts.
    const v = view(book({ score: [point("2027-01-07", -per100 || 9), point("2027-01-08", per100)] }), NOON);
    expect.soft(v.state).toBe(state);
    expect.soft(v.title).toBe(title);
    expect.soft(figure(v.s.per100)).toBe(shown);
  });

  it("stands whoever is ahead higher in the picture (the potato's plinth is drawn first)", () => {
    const [potatoB, meB] = heights("behind"), [potatoA, meA] = heights("ahead"), [potatoL, meL] = heights("level");
    expect.soft(potatoB).toBeLessThan(meB); // a smaller y is higher up
    expect.soft(meA).toBeLessThan(potatoA);
    expect.soft(meL).toBe(potatoL);
  });

  it("says no figure at all with no score", () => {
    for (const score of [undefined, []]) {
      const v = view(book({ score }), NOON);
      expect.soft([v.state, v.title, v.s, v.old]).toEqual(["none", "My rival is a potato.", undefined, false]);
      expect.soft(stateOf(score)).toBe("none");
    }
    expect.soft(scene({ state: "none" })).not.toContain("$");
  });
});

describe("an old score is never told as today's", () => {
  // Thursday 24 December 2026: the 25th is a holiday, so its two trading days are Monday 28 and Tuesday 29.
  const thursday = (per100) => book({ asOf: "2026-12-26", score: [point("2026-12-24", per100)] });
  it.each(["2026-12-24T22:00:00Z", "2026-12-27T17:00:00Z", "2026-12-29T22:00:00Z"])("reads as now at %s", (iso) => {
    expect(view(thursday(-3), at(iso)).title).toBe("The potato is beating me.");
  });
  it.each([
    [-3, "On December\u00a024, the potato was beating me."],
    [3, "On December\u00a024, I was beating a potato."],
    [0, "On December\u00a024, I was tied with a potato."],
  ])("names its day from the third trading day on (%s)", (per100, title) => {
    expect(view(thursday(per100), at("2026-12-30T05:30:00Z")).title).toBe(title);
  });
});

describe("the last three trades", () => {
  it("shows nothing that is not public yet, whatever the file holds", () => {
    // A trade closed on 4 January joins on 19 January (the 18th is a holiday); the page is built on the 11th.
    const early = trade("ZZWAIT", "2026-12-04", "2027-01-04", 90);
    const held3 = view(book({ rows: [...book().rows, ...early] }), NOON);
    expect.soft(held3.three.map((c) => c.t)).toEqual(["CCC", "DDD", "BBB"]);
    expect.soft(JSON.stringify(held3)).not.toContain("ZZWAIT");
    expect.soft(view(book({ rows: [...book().rows, ...early] }), at("2027-01-19T05:30:00Z")).three.map((c) => c.t)).toContain("ZZWAIT");
  });

  it("under the same-day record holds a day's own trade until 16:00 New York", () => {
    const b = book({ sameDayFrom: "2026-12-30", rows: [...book().rows, ...trade("ZZDAY", "2027-01-08", "2027-01-11", 90)] });
    expect.soft(JSON.stringify(view(b, NOON).three)).not.toContain("ZZDAY");
    expect.soft(JSON.stringify(view(b, at("2027-01-11T21:00:00Z")).three)).toContain("ZZDAY");
  });

  it("takes only finished options trades that opened in the record from an analysis, as the score does", () => {
    const [entry, exit] = trade("EEE", "2026-12-04", "2026-12-14", 50);
    for (const bad of [[entry, { ...exit, carriedIn: true }], [entry, { ...exit, kind: "shares" }], [{ ...entry, analysis: undefined }, exit], [entry]]) {
      expect.soft(lastThree([...book().rows, ...bad]).map((c) => c.t)).toEqual(["CCC", "DDD", "BBB"]);
    }
    expect.soft(lastThree([...book().rows, entry, exit]).map((c) => c.t)).toContain("EEE");
  });

  it("is left out with fewer than three", () => {
    expect(view(book({ rows: book().rows.slice(0, 4) }), NOON).three).toBeNull();
  });

  it("tells each as it went, and counts wins and losses as they are", () => {
    const [c, d, b] = view(book(), NOON).three; // losses first, then the newest first
    expect.soft([said(c), result(c), held(c)]).toEqual(["I said it would stay in a range.", "−$5", "Opened Dec\u00a04, closed Dec\u00a010."]);
    expect.soft([said(b), result(b)]).toEqual(["I said it would go down.", "+$35"]);
    expect.soft(said(d)).toBe("I said it would go up.");
    expect.soft(threeHead([b, c, d], false)).toBe("My last three trades: 2 won, 1 lost.");
    expect.soft(threeHead([c, c, c], false)).toBe("My last three trades: all lost.");
    expect.soft(threeHead([b, b, b], false)).toBe("My last three trades: all won.");
  });

  it("says trades wait ten days only while they do", () => {
    const waits = view(book(), NOON), sameDay = view(book({ sameDayFrom: "2026-12-30" }), NOON), back = view(book({ sameDayFrom: "2026-12-30", sameDayUntil: "2027-01-08" }), NOON);
    expect.soft([waits.delayed, sameDay.delayed, back.delayed]).toEqual([true, false, true]);
    expect.soft(threeHead(waits.three, true)).toMatch(/^The last three I can show you: /);
    expect.soft(threeLead("2026-12-02", true)).toContain("ten trading days after it is made");
    expect.soft(threeLead("2026-12-02", false)).toContain("the day it is made");
  });
});

describe("the count of all trades", () => {
  it("adds up, and names a trade that closed even", () => {
    expect.soft(tally("2026-12-02", point("2027-01-08", 1))).toBe("All 9 since December\u00a02: 2 won, 3 lost, 4 still open.");
    expect.soft(tally("2026-12-02", point("2027-01-08", 1, { trades: 10 }))).toBe("All 10 since December\u00a02: 2 won, 3 lost, 1 even, 4 still open.");
    expect.soft(scoreLine("2026-12-02", point("2027-01-08", 1))).toContain("9 options trades, December\u00a02\u00a0to\u00a0January\u00a08.");
  });
});

it("the committed data makes a page, today, in words the site may use", () => {
  const v = view(parseBook(data), newYorkMoment(new Date()));
  const all = [v.title, scene({ state: v.state, me: v.s && figure(v.s.per100) }), v.three && threeHead(v.three, v.delayed), threeLead(v.opened, v.delayed)].join(" ");
  for (const b of BANNED) expect.soft(all).not.toMatch(b.re ?? b);
});
