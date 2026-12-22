/**
 * The hero deck's six cards: one analysis, opened part by part (stock-analyst-platform#4746; #4411 for the drawings).
 *
 * Source-level, like `hero-outlook.test.mjs`. The dot list (`CARDS`) and the `.dcard` children are two
 * hand-kept lists that nothing else ties together; `hero-deck.js` is count-agnostic, so a card added
 * to one and not the other would ship a dot that opens nothing (or a card no dot reaches).
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = new URL("../../", import.meta.url).pathname;
const read = (p) => readFileSync(join(root, p), "utf8");
const deck = read("src/components/HeroDeck.astro");
const unescape = (s) => s.replace(/&amp;/g, "&");

// The slides, in server-rendered order.
function renderedSlides() {
  const body = deck.slice(deck.indexOf("<figure"));
  return [...body.matchAll(/<div role="group" aria-roledescription="slide" aria-label="([^"]+)"/g)].map((m) => unescape(m[1]));
}
const dotNames = () => JSON.parse(deck.match(/const CARDS = (\[[\s\S]*?\]);/)[1].replace(/,\s*\]/, "]"));

describe("the dots and the cards are one list", () => {
  it("has a dot for every card, in the same order, the Macro card third", () => {
    const slides = renderedSlides();
    expect.soft(dotNames()).toEqual(slides);
    expect.soft(slides).toEqual([
      "Analysis", "Technicals & levels", "Macro & regime",
      "Options & short interest", "Earnings history", "Insiders",
    ]);
  });

  it("holds no card of the reader's own positions: they are the block directly below", () => {
    expect.soft(deck).not.toMatch(/<(PortfolioCard|PositionCard)\b/);
  });

  it("opens on the Analysis every time and holds it for 12 seconds, the others for 5", () => {
    const js = read("public/js/hero-deck.js");
    expect.soft(js).toContain("var front = 0;");
    expect.soft(js).not.toContain("Math.random");
    expect.soft(js).toContain("setTimeout(turn, front === 0 ? 12000 : 5000)");
    expect.soft(js).toContain("setTimeout(turn, 12000)");
    expect.soft(js).toContain("if (!paused && !hover && !reduce) next();");
  });
});

describe("no plan or tier word in any card", () => {
  it("each note is `section · <data kind>`, and none names a plan", () => {
    const notes = [...deck.matchAll(/<span class="dcard__note">([^<]*)<\/span>/g)].map((m) => m[1]);
    expect.soft(notes).toEqual([
      "section · price data", "section · macro data", "section · options data",
      "section · earnings data", "section · insider filings",
    ]);
    // The deck's own source. The plan the read was run on is said once, in the caption under the deck
    // (READ_CAPTION), never on a card. "10b5-1 plan" is the insider-trading term, not a subscription plan.
    const ownWords = deck.replace(/\/\*[\s\S]*?\*\//g, "").replace(/10b5-1 plan|sw--plan|underPlan/g, "");
    expect.soft(ownWords).not.toMatch(/every plan|\bCore\b|\bPremium\b|\bFree\b|\bplan\b(?! \()|\btier\b/i);
  });
});

// #4415 closed 2026-10-19: the product's Macro board shows the VIX and the S&P 500 (#4432/#4438).
describe("card 3 draws the Macro board's tiles", () => {
  it("leads with the 10-year Treasury and inflation, each drawn from the read's own rows, with their source lines below", () => {
    const macro = deck.slice(deck.indexOf('data-key="macro"'), deck.indexOf('data-key="cone"'));
    expect.soft(macro).toContain('<MacroTile row="treasury-10y" width={470} phoneWidth={259} board={READ_MACRO_BOARD} />');
    expect.soft(macro).toContain('<MacroTile row="inflation" width={470} phoneWidth={259} board={READ_MACRO_BOARD} />');
    // The VIX and the S&P 500 are not licensed for this site's pages (Security, stock-analyst-platform#3046).
    expect.soft(macro).not.toContain('row="vix"');
    expect.soft(macro).not.toContain('row="sp500"');
    expect.soft(macro).toContain("MACRO_SOURCE_LINES");
    expect.soft(macro).not.toContain("Economic calendar");
  });
});

describe("every fixture figure the deck reads exists", () => {
  // Astro prints `undefined` as nothing, so a misspelt or misplaced property builds green and drops
  // the figure from the card (Designer gate on #147: "sellers · buyer" lost its counts).
  it("resolves each FIXTURE.property in the template to a defined value", async () => {
    const fixture = await import("../charts/site-fixture.mjs");
    const body = deck.slice(deck.indexOf("---", 3));
    const refs = [...new Set([...body.matchAll(/\b([A-Z][A-Z_]+)\.([A-Za-z]+)\b/g)].map((m) => `${m[1]}.${m[2]}`))];
    expect.soft(refs.length).toBeGreaterThan(10);
    for (const ref of refs) {
      const [obj, prop] = ref.split(".");
      if (!(obj in fixture)) continue;
      expect.soft(fixture[obj][prop], ref).not.toBeUndefined();
    }
  });

  it("states the Insiders closing counts in words", () => {
    expect.soft(deck).toContain('{plural(INSIDERS.sellers, "seller")} · {plural(INSIDERS.buyers, "buyer")}');
  });
});

describe("the v2.52 cards (stock-analyst-platform#4410, #4422)", () => {
  const band = read("src/components/OutlookBand.astro");

  it("the deck's Outlook is the Analysis drawing, and the synthesis Outlook keeps its row", () => {
    expect.soft(deck).toContain("<OutlookBand deck />");
    expect.soft(band).toContain('analysisCardSvg("desk") + analysisCardSvg("phone")');
    expect.soft(band).toContain("proof__hzrow"); // still rendered for the page's other Outlook
    expect.soft(read("src/styles/site.css")).not.toContain(".dcard--outlook .proof__hzrow");
  });

  it("Insiders states each seller's title, amount and share", () => {
    expect.soft(deck).toContain("INSIDER_ROWS.map");
    expect.soft(deck).toContain('class="dk-only"><span>Latest trade</span>');
  });

  it("ships no review-only .v5 class in the stylesheet", () => {
    expect.soft(read("src/styles/site.css")).not.toMatch(/\.v5\.dcard/);
  });
});
