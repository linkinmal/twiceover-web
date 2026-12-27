/**
 * @vitest-environment jsdom
 *
 * The stock box on /potato (stock-analyst-platform#4776), on the site's own symbol index and the markup the page
 * writes. What is asserted is whether the press is let through: jsdom does not navigate.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ALIASES } from "../blog/search/aliases.mjs";
import index from "../data/symbol-index.json";
import PAGE from "../pages/potato.astro?raw";
import { matchSection } from "./match.mjs";
import matches from "./matches.json";
import { SAY, mountPotatoBox, suggest } from "./box.js";

const INDEX = index.symbols;
const FORM = PAGE.match(/<form class="pt-box[\s\S]*?<\/form>/)[0];

async function mount(rows = INDEX) {
  document.body.innerHTML = `${matchSection(matches)}<div class="pt-sign">${FORM}</div><a class="pt-again" href="#entry-ticker">Type in your stock</a>`;
  document.querySelector(".pt-sign").scrollIntoView = vi.fn();
  mountPotatoBox(document, { loadIndex: () => Promise.resolve(rows) });
  const input = document.getElementById("entry-ticker");
  input.focus();
  await Promise.resolve();
  await Promise.resolve();
  const type = (value) => {
    input.value = value;
    input.dispatchEvent(new window.Event("input", { bubbles: true }));
  };
  /** Whether the press goes out, and with what. */
  const press = () => {
    const event = new window.Event("submit", { bubbles: true, cancelable: true });
    document.getElementById("entry-form").dispatchEvent(event);
    return event.defaultPrevented ? null : input.value;
  };
  const options = () => [...document.querySelectorAll('[role="option"]')];
  return { input, type, press, rows: options, say: () => document.querySelector(".pt-say").textContent };
}

describe("the stock box on /potato", () => {
  let box;
  beforeEach(async () => {
    box = await mount();
  });

  it.each([
    ["Tesla", "TSLA"],
    ["TESLA", "TSLA"],
    ["apple", "AAPL"],
    ["Ford", "F"],
    ["Google", "GOOGL"],
    ["Facebook", "META"],
    ["Coke", "KO"], // COKE is a symbol, of another company
    // Not one word of letters: the shared matcher does not open on these, and the worker drops them (PR 302).
    ["Home Depot", "HD"],
    ["Bank of America", "BAC"],
    ["McDonald's", "MCD"],
    ["McDonald’s", "MCD"], // as a phone types it
    ["Wells Fargo", "WFC"],
    ["Advanced Micro Devices", "AMD"],
    ["general motors", "GM"],
    ["Lowe's", "LOW"],
    ["Coca-Cola", "KO"],
    ["Procter and Gamble", "PG"],
    ["AT&T", "T"],
    ["3M", "MMM"],
    ["The Home Depot", "HD"],
    ["Exxon Mobil", "XOM"],
    ["O'Reilly", "ORLY"], // listed as "O REILLY"
    ["Morgan Stanley", "MS"], // among its funds
    ["Intel", "INTC"],
    ["Target", "TGT"],
  ])("holds back %s, keeps the list open on %s, and sends it once it is tapped", (name, symbol) => {
    box.type(name);
    box.input.blur(); // a press on the button takes the focus, and the list with it
    expect(box.press()).toBeNull();
    expect.soft(box.say()).toBe(SAY.choose);
    expect.soft(document.activeElement).toBe(box.input);
    const row = box.rows().find((r) => r.dataset.symbol === symbol);
    row.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    expect.soft(box.input.value).toBe(symbol);
    expect.soft(box.say()).toBe("");
    expect.soft(box.press()).toBe(symbol);
  });

  // The Designer's two (PR 302): Intel was not in its own list, and Apple stood under Apple iSports Group.
  it.each([["Intel", "INTC"], ["Apple", "AAPL"], ["Target", "TGT"], ["Home Depot", "HD"], ["McDonald's", "MCD"], ["Bank of America", "BAC"], ["Coca-Cola", "KO"], ["Tesla", "TSLA"]])(
    "puts %s's own stock in the first row",
    (name, symbol) => {
      box.type(name);
      expect(box.rows()[0].dataset.symbol).toBe(symbol);
    },
  );

  it("prepares the index's names once, not at each key", () => {
    let reads = 0;
    const count = (row) => new Proxy(row, { get: (target, key) => ((reads += key === "1" ? 1 : 0), target[key]) });
    const index = [["AIO", "Intelligence Income Fund"], ["INTC", "INTEL CORP"]].map(count);
    // Two words, so the shared matcher itself reads no name.
    for (const text of ["in t", "in te", "in tel"]) suggest(text, index);
    expect(reads).toBe(index.length);
  });

  it("sends the other company too, when its row is the one tapped", () => {
    box.type("coke");
    expect(box.press()).toBeNull();
    box.rows().find((r) => r.dataset.symbol === "COKE").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    expect(box.press()).toBe("COKE");
  });

  it.each(["NVDA", "nvda", " tsla ", "F", "A", "SPY"])("sends the symbol %j as typed", (symbol) => {
    box.type(symbol);
    expect(box.press()).toBe(symbol.trim());
    expect(box.say()).toBe("");
  });

  it.each([["$NVDA", "NVDA"], [" $tsla", "tsla"]])("sends the symbol of %j, without the $ the worker would drop it for", (typed, sent) => {
    box.type(typed);
    expect.soft(box.rows()[0].dataset.symbol).toBe(sent.toUpperCase());
    expect.soft(box.press()).toBe(sent);
  });

  it("holds a name behind a $ too, and answers a $ alone as an empty press", () => {
    box.type("$Tesla");
    expect.soft(box.press()).toBeNull();
    expect.soft(box.say()).toBe(SAY.choose);
    box.type("$");
    expect.soft(box.press()).toBeNull();
    expect.soft(box.say()).toBe(SAY.empty);
  });

  it("opens on no question and no mark", () => {
    for (const text of ["what is nvda", "should i buy tesla", "&", "...", "' '"]) expect.soft(suggest(text, INDEX).entries, text).toEqual([]);
  });

  it("sends text the index has nothing for, and any text before the index has loaded", async () => {
    box.type("zzzzq");
    expect.soft(box.press()).toBe("zzzzq");
    const slow = await mount([]);
    slow.type("Tesla");
    expect.soft(slow.press()).toBe("Tesla");
  });

  it("answers an empty press with one line, gone at the next key", () => {
    box.input.blur();
    expect.soft(box.press()).toBeNull();
    expect.soft(box.say()).toBe("Type a stock first. NVDA works.");
    expect.soft(document.activeElement).toBe(box.input);
    expect.soft(box.rows()).toHaveLength(0);
    box.type("N");
    expect.soft(box.say()).toBe("");
  });

  it.each([["the top", ".pt-jump"], ["the foot", ".pt-again"]])("puts the cursor in the box from %s of the page", (_, way) => {
    box.input.blur();
    document.querySelector(way).click();
    expect.soft(document.activeElement).toBe(box.input);
    expect.soft(document.querySelector(".pt-sign").scrollIntoView).toHaveBeenCalled();
  });

  it("offers a stock for every other name on the list, once", () => {
    for (const [name, symbol] of ALIASES) {
      const { entries } = suggest(name, INDEX);
      expect.soft(entries[0][0], name).toBe(symbol);
      expect.soft(entries.filter(([s]) => s === symbol), name).toHaveLength(1);
    }
  });
});

it("the message is inside the form, above where the list opens, so the list never covers it", () => {
  expect(FORM).toMatch(/<\/button>\s*<p class="pt-say" role="status"><\/p>\s*<\/form>$/);
});
