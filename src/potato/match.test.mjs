/**
 * The match at the top of /potato (stock-analyst-platform#3046). An unattended run adds matches to the data file, so
 * what is asserted is that a wrong file is refused, and that the section says what the file says. The cases are
 * invented; only the last block reads the real file, and it holds when a match is added.
 */
import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";
import { BANNED } from "../../ci/content-rules.mjs";
import D from "./match-drawings.json";
import { matchSection, parseMatches, score, scoreWords } from "./match.mjs";
import real from "./matches.json";

const match = (over = {}) => ({
  id: "bank",
  them: "The Bank",
  drawing: "fed",
  headline: "A potato beat the Bank.",
  about: "At guessing its own rate for 2026.",
  said: { them: ["1.0%", "its forecast"], potato: ["2.0%", "“It won’t change.”"] },
  result: ["The rate ended 2026 at", "2.5%"],
  rounds: { 2023: "them", 2024: "draw", 2025: "them", 2026: "potato" },
  next: { when: "December 2027", them: "3.0%", potato: "2.5%" },
  ...over,
});
const street = (over = {}) => match({ id: "street", them: "Wall Street", drawing: "wallStreet", headline: "Wall Street beat a potato.", about: "At guessing the S&P 500.", rounds: { 2026: "them" }, result: undefined, next: undefined, ...over });
const page = (...matches) => new JSDOM(matchSection({ matches })).window.document.querySelector(".pt-match");
const said = (el) => el.textContent.replace(/\s+/g, " ").trim();

describe("a wrong data file is refused, with the reason", () => {
  it.each([
    ["no match", { matches: [] }, /matches/],
    ["a key misspelt", { matches: [match({ reslt: ["a", "b"] })] }, /reslt/],
    ["a key of `next` left out", { matches: [match({ next: { when: "end of 2027", them: "3%" } })] }, /next\.potato/],
    ["no drawing of that name", { matches: [match({ drawing: "bank" })] }, /drawing/],
    ["a winner that is nobody", { matches: [match({ rounds: { 2026: "fed" } })] }, /rounds\.2026/],
    ["a round that is not a year", { matches: [match({ rounds: { "Dec 2026": "potato" } })] }, /a round is a year/],
    ["no round", { matches: [match({ rounds: {} })] }, /bank: no round/],
    ["a year left out", { matches: [match({ rounds: { 2023: "them", 2025: "them", 2026: "potato" } })] }, /bank: 2024 is missing/],
    ["the potato's win told as a loss", { matches: [match({ headline: "The Bank beat a potato." })] }, /headline reads as "them"/],
    ["the potato's loss told as a win", { matches: [match({ rounds: { 2026: "them" } })] }, /headline reads as "potato"/],
    ["a draw told as a win", { matches: [match({ rounds: { 2026: "draw" } })] }, /headline reads as "potato"/],
    ["a win told as a draw", { matches: [match({ headline: "The Bank and a potato tied." })] }, /headline reads as "draw"/],
    ["a figure wider than its plinth", { matches: [match({ said: { them: ["20 of 21 firms", "were closer"], potato: ["1", "x"] } })] }, /said\.them\.0/],
    ["one opponent twice", { matches: [match(), match()] }, /same id/],
  ])("%s", (_, data, reason) => {
    expect(() => matchSection(data)).toThrow(reason);
  });
});

describe("the score", () => {
  it("is counted from the rounds", () => {
    expect.soft(score(match())).toEqual({ them: 2, potato: 1, draws: 1, since: "2023", last: "potato" });
    expect.soft(scoreWords(match())).toEqual(["The Bank 2,", "the potato 1", "1 draw, since 2023"]);
    expect.soft(scoreWords(street())).toEqual(["Wall Street 1,", "the potato 0", "in 2026"]);
  });

  it("gives every round one mark, oldest first, named for who won it", () => {
    const rows = [...page(match()).querySelectorAll(".pt-rounds li")];
    expect.soft(rows.map((li) => li.querySelector(".visually-hidden").textContent)).toEqual(["2023: The Bank", "2024: a draw", "2025: The Bank", "2026: the potato"]);
    expect.soft(rows.every((li) => li.querySelector("svg"))).toBe(true);
  });
});

describe("the picture", () => {
  /** Each plinth's height down the picture: [the potato's, the opponent's], in the order they are drawn. */
  const tops = (html) => [...html.matchAll(/<text [^>]*?y="(\d+)"[^>]*class="pt-fig"/g)].map((m) => +m[1]);
  it.each([
    ["potato", "A potato beat the Bank.", "fedLost", (potato, them) => potato < them],
    ["them", "The Bank beat a potato.", "fedWon", (potato, them) => them < potato],
    ["draw", "The Bank and a potato tied.", "fedDrew", (potato, them) => them === potato],
  ])("after a last round to %s stands them right, with the right face", (last, headline, face, right) => {
    const html = matchSection({ matches: [match({ headline, rounds: { 2025: "draw", 2026: last } })] });
    expect.soft(right(...tops(html))).toBe(true);
    expect.soft(["fedLost", "fedWon", "fedDrew"].filter((k) => html.includes(D[k]))).toEqual([face]);
  });

  it("is read aloud as both answers, and text that looks like markup stays text", () => {
    const el = page(match({ said: { them: ["1%", 'it said "<b>"'], potato: ["2%", "“It won’t change.”"] } }));
    expect(el.querySelector("svg").getAttribute("aria-label")).toBe('The Bank: 1%, it said "<b>". The potato: 2%, “It won’t change.”');
  });
});

describe("the section", () => {
  it("draws the first match whole and the others as rows", () => {
    const el = page(street(), match());
    expect.soft(el.querySelector("h1").textContent).toBe("Wall Street beat a potato.");
    expect.soft(el.querySelector(".pt-who").textContent).toBe("At guessing the S&P 500.");
    expect.soft(el.querySelectorAll(".pt-match-scene")).toHaveLength(1);
    expect.soft(el.querySelector(".pt-result"), "no result, no band").toBeNull();
    expect.soft([...el.querySelectorAll(".pt-score")].map(said)).toEqual(["Wall Street 1, the potato 0 in 2026", "The Bank 2, the potato 1 1 draw, since 2023"]);
    expect.soft(el.querySelectorAll(".pt-rounds"), "one round, no strip").toHaveLength(1);
    expect.soft(el.querySelectorAll(".pt-rule"), "the rule is said once").toHaveLength(1);
  });

  it("writes the next match as the file has it", () => {
    expect(said(page(match()).querySelector(".pt-next"))).toBe("Next match: December 2027. The Bank says 3.0%, the potato says 2.5%.");
  });
});

describe("the real file", () => {
  it("makes a section, in words the site may use", () => {
    const text = said(page(...parseMatches(real)));
    for (const b of BANNED) expect.soft(text).not.toMatch(b.re ?? b);
  });

  // Read on federalreserve.gov: ai-team/growth/potato-versus.md, "The score". A later year is added, these do not change.
  it("keeps the Fed's eleven years as they went", () => {
    const { rounds } = parseMatches(real).find((m) => m.id === "fed");
    const went = (who) => Object.keys(rounds).filter((y) => +y <= 2026 && rounds[y] === who).map(Number);
    expect.soft(went("them")).toEqual([2017, 2018, 2022, 2023, 2024, 2025]);
    expect.soft(went("potato")).toEqual([2016, 2019, 2026]);
    expect.soft(went("draw")).toEqual([2020, 2021]);
  });
});
