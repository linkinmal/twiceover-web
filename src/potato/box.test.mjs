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
import { SAY, mountPotatoBox, suggest } from "./box.js";

const INDEX = index.symbols;
const FORM = PAGE.match(/<form class="pt-box[\s\S]*?<\/form>/)[0];

async function mount(rows = INDEX) {
  document.body.innerHTML = `<div class="pt-sign">${FORM}</div><a class="pt-again" href="#entry-ticker">Type in your stock</a>`;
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

  it("sends the other company too, when its row is the one tapped", () => {
    box.type("coke");
    expect(box.press()).toBeNull();
    box.rows().find((r) => r.dataset.symbol === "COKE").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    expect(box.press()).toBe("COKE");
  });

  it.each(["NVDA", "nvda", " tsla ", "F", "A", "SPY"])("sends the symbol %j as typed", (symbol) => {
    box.type(symbol);
    expect(box.press()).toBe(symbol);
    expect(box.say()).toBe("");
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

  it("puts the cursor in the box from the foot of the page", () => {
    box.input.blur();
    document.querySelector(".pt-again").click();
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
