/**
 * The site's ONE list of analysis sections (stock-analyst-platform#3829; homepage build reference
 * `ai-team/design/assets/homepage-3818-v3-2026-09-23.html`, ADR 0991; plan placement ADR 0929 and its
 * Amendment 3, which struck Options structures to make thirteen).
 *
 * ADR 0990: "One section list. The analysis page's section names and plan placement must never
 * disagree with /pricing or the homepage band." Every surface that names a section or counts them
 * reads this module, so these tests pin the list itself; the pages' own tests assert that they read it.
 */
import { describe, expect, it } from "vitest";
import { SECTIONS, PLANS, sectionsOn, sectionCountLine, sectionGroups } from "./sections.mjs";

describe("the thirteen sections", () => {
  it("lists them in the app's order (ADR 0658 Amendment 4), each with its plan", () => {
    expect(SECTIONS.map((s) => [s.name, s.plan])).toEqual([
      ["Projected prices", "free"],
      ["Fundamentals", "free"],
      ["Technicals & levels", "free"],
      ["Options & short interest", "core"],
      ["Earnings & dividends", "core"],
      ["Earnings history", "premium"],
      ["Large options trades", "premium"],
      ["Sector regime", "free"],
      ["Peers & relative position", "free"],
      ["Insiders", "premium"],
      ["News & catalysts", "core"],
      ["Voices", "core"],
      ["Macro & regime", "free"],
    ]);
  });

  it("never lists Options structures (ADR 0929 Amendment 3)", () => {
    expect(SECTIONS.map((s) => s.name.toLowerCase())).not.toContain("options structures");
  });

  it("gives every section a unique key, a tagline, and a short name for the synthesis chips", () => {
    expect.soft(new Set(SECTIONS.map((s) => s.key)).size).toBe(SECTIONS.length);
    for (const s of SECTIONS) {
      expect.soft(s.tagline, s.name).toMatch(/\.$/);
      expect.soft(s.short, s.name).toBeTruthy();
    }
    // The one chip that shortens: the synthesis block has twelve pills to fit.
    expect.soft(SECTIONS.find((s) => s.key === "peers").short).toBe("Peers");
  });

  it("carries Growth's five corrected captions", () => {
    // #3693 second pass (stock-analyst-platform commit 91727c5b), in both build references
    // (homepage-3818-v3-2026-09-23.html and pricing-page-c4-three-plans-2026-09-24.html).
    const tagline = (key) => SECTIONS.find((s) => s.key === key).tagline;
    expect.soft(tagline("technicals")).toBe("Moving averages, momentum, the 52-week range and how the stock has moved before.");
    expect.soft(tagline("sector")).toBe("The sector's own strength and valuation trend.");
    expect.soft(tagline("peers")).toBe(
      "P/E and 3-month return against the stock's closest peers, and how the stock moves with its sector and the market.",
    );
    expect.soft(tagline("outlook")).toBe("Where our analysis projects the price, by when, and the reason behind it.");
    expect.soft(tagline("voices")).toBe("What prominent traders on X are saying about the stock.");
    expect.soft(tagline("options")).toBe(
      "The options market's expected move and skew, and how heavily the stock is shorted.",
    );
    expect.soft(tagline("macro")).toBe("The backdrop: the VIX, the S&P 500, rates, inflation, jobs, the dollar and commodities.");
  });
});

describe("plan placement", () => {
  it("counts 6 on Free, 10 on Core and all 13 on Premium — each plan includes the ones below it", () => {
    expect.soft(PLANS).toEqual(["free", "core", "premium"]);
    expect.soft(sectionsOn("free")).toHaveLength(6);
    expect.soft(sectionsOn("core")).toHaveLength(10);
    expect.soft(sectionsOn("premium")).toHaveLength(13);
    for (const s of sectionsOn("free")) expect.soft(sectionsOn("core")).toContain(s);
  });

  it("names sections on the facts strip, not plan counts (#4498)", () => {
    expect(sectionCountLine()).toBe("Sections in our analysis, from the projected prices and Voices to insiders, the largest options trades and the macro board.");
    expect(sectionCountLine()).not.toMatch(/Free|Core|Premium/);
  });
});

describe("the /pricing table's groups (ADR 0912 Amendment 1 ruling 2)", () => {
  it("groups each section under the plan that adds it, in the app's order", () => {
    // The table lists each section once, under the lowest plan that includes it, in the list's order.
    expect(sectionGroups().map((g) => [g.label, g.sections.map((s) => s.name)])).toEqual([
      ["On every plan", ["Projected prices", "Fundamentals", "Technicals & levels", "Sector regime", "Peers & relative position", "Macro & regime"]],
      ["Added on Core", ["Options & short interest", "Earnings & dividends", "News & catalysts", "Voices"]],
      ["Added on Premium", ["Earnings history", "Large options trades", "Insiders"]],
    ]);
  });

  it("covers every section exactly once, so the table's totals are the plans' own counts", () => {
    const listed = sectionGroups().flatMap((g) => g.sections);
    expect.soft(listed).toHaveLength(SECTIONS.length);
    expect.soft(new Set(listed.map((s) => s.key)).size).toBe(SECTIONS.length);
    expect.soft(sectionGroups().map((g) => g.plan)).toEqual(PLANS);
  });
});
