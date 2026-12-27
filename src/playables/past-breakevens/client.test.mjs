// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { UNDER_LINE } from "../../report-count/count.mjs";
import { SETTLE_MS, init } from "./client.mjs";
import { openingExample } from "./example.mjs";
import { BOXES, MESSAGES } from "./form.mjs";
import { STOCKS, TODAY } from "./stocks.fixture.mjs";
import { toolHtml } from "./view.mjs";

const NOON = () => new Date(`${TODAY}T17:00:00Z`);
const $ = (s) => document.querySelector(s);
const served = () => {
  document.body.innerHTML = toolHtml({ stocks: STOCKS, today: TODAY, opening: openingExample(STOCKS, TODAY) });
  return $("[data-past]");
};
const type = (name, value) => {
  $(`#pb-${name}`).value = value;
  $(`#pb-${name}`).dispatchEvent(new Event("input", { bubbles: true }));
};
const pick = (name, value) => {
  $(`#pb-${name}`).value = value;
  $(`#pb-${name}`).dispatchEvent(new Event("change", { bubbles: true }));
};
const settle = () => vi.advanceTimersByTime(SETTLE_MS);
const lead = () => $(".pb-lead-line").textContent;
const values = () => BOXES.map((name) => $(`#pb-${name}`).value);
const message = (name) => $(`#pb-${name}-x`).textContent;

describe("the past-breakevens block script", () => {
  let root;
  beforeEach(() => {
    vi.useFakeTimers();
    root = served();
  });
  afterEach(() => vi.useRealTimers());

  it("leaves the served example as it is and shows the controls", () => {
    const before = $("[data-out] svg").outerHTML;
    expect.soft([...root.querySelectorAll("[data-js]")].every((n) => n.hidden)).toBe(true);
    init(root, { now: NOON });
    expect.soft([...root.querySelectorAll("[data-js]")].some((n) => n.hidden)).toBe(false);
    expect.soft($("[data-out] svg").outerHTML).toBe(before);
    expect.soft(lead()).toBe("After 2 of its last 4 reports, BAC moved further than one of your breakevens is from today's price: 0 up, 2 down.");
    expect.soft($(".pb-trade").textContent).toMatch(/^Made-up example\./);
  });

  it("puts a reload's leftovers back to the example the figure shows", () => {
    $("#pb-price").value = "77";
    $("#pb-stock").value = "JPM";
    $("#pb-kind").value = "straddle";
    init(root, { now: NOON });
    expect.soft(values()).toEqual(["50.00", "2027-01-15", "49", "51", "0.50"]);
    expect.soft([$("#pb-stock").value, $("#pb-kind").value]).toEqual(["BAC", "condor"]);
  });

  describe("once running", () => {
    beforeEach(() => init(root, { now: NOON }));

    it("typing recounts at once, and the made-up price keeps its mark until the reader types one", () => {
      type("k1", "47");
      expect.soft(lead()).toContain("After none of its last 4 reports did BAC move further than either");
      expect.soft($(".pb-trade").textContent).toMatch(/^Made-up price\. BAC at \$50\.00: iron condor, sold 47 put/);
      expect.soft($("[data-ours]").textContent).toBe("$50.00 is a price we made up. Type BAC's current price.");
      expect.soft($("[data-ours]").hidden).toBe(false);
      expect.soft($(".pb-under").textContent).toBe(UNDER_LINE);
      settle();
      expect.soft($("[data-say]").textContent, "the line beside the boxes too").toMatch(/^Made-up price\. After none/);
      type("price", "");
      settle();
      expect.soft($(".pb-trade").textContent, "the old picture stays, and its mark with it").toMatch(/^Made-up price\./);
      expect.soft($("[data-ours]").hidden).toBe(true);
      type("price", "50");
      settle();
      expect.soft($(".pb-trade").textContent).toMatch(/^BAC at \$50\.00: iron condor, sold 47 put/);
      expect.soft($("[data-say]").textContent).toMatch(/^After none/);
    });

    it("another trade on the made-up price starts from empty boxes: 50.00 is never taken for the stock's price", () => {
      pick("kind", "put-credit");
      expect.soft(values()).toEqual(["", "", "", "", ""]);
      type("k1", "49");
      type("net", "0.60");
      settle();
      expect.soft(lead()).toBe("How BAC moved after its last 4 reports.");
      expect.soft($("[data-out]").textContent).not.toContain("$50.00");
      expect.soft($("[data-ours]").hidden).toBe(true);
    });

    it("another trade on the made-up price keeps a date the reader set", () => {
      type("expires", "2027-02-19");
      pick("kind", "put-credit");
      expect.soft(values()).toEqual(["", "2027-02-19", "", "", ""]);
    });

    it("goes back to the last trade typing stopped on, not to one passed through on the way", () => {
      pick("stock", "JPM");
      for (const [name, value] of [["price", "300"], ["expires", "2027-01-15"], ["k1", "290"], ["k2", "310"], ["net", "4"], ["net", "45"], ["net", "450"]]) type(name, value);
      settle();
      expect.soft(message("net")).toBe(MESSAGES.perShare);
      expect.soft(lead(), "45.00 was never this trade's price").toBe("How JPM moved after its last 4 reports.");
      type("net", "1.50");
      settle();
      for (const value of ["1.5", "15", "150", "1500"]) type("net", value);
      settle();
      expect.soft($(".pb-trade").textContent).toContain("collected $1.50");
      for (const value of ["45", "4", ""]) type("net", value);
      expect.soft($("[data-hint]").hidden, "nothing is asked of an empty box").toBe(true);
      settle();
      expect.soft($(".pb-trade").textContent, "an emptied box goes back too").toContain("collected $1.50");
    });

    it("picking a stock empties the boxes and shows its moves, and the full trade brings the count", () => {
      pick("stock", "JPM");
      expect.soft(values()).toEqual(["", "", "", "", ""]);
      expect.soft(lead()).toBe("How JPM moved after its last 4 reports.");
      expect.soft(root.querySelectorAll(".pb-past, .pb-ground")).toHaveLength(0);
      for (const [name, value] of [["price", "300"], ["expires", "2027-01-15"], ["k1", "290"], ["k2", "310"]]) type(name, value);
      expect.soft(lead(), "no count while a box is empty").toBe("How JPM moved after its last 4 reports.");
      type("net", "1.50");
      expect.soft(lead()).toBe("After 1 of its last 4 reports, JPM moved further than one of your breakevens is from today's price: 0 up, 1 down.");
    });

    it("picking a trade relabels its boxes, empties its strikes and price, and keeps the stock price the reader typed and the date", () => {
      type("price", "50");
      pick("kind", "put-credit");
      expect.soft(values()).toEqual(["50", "2027-01-15", "", "", ""]);
      expect.soft($("label[for=pb-k1]").textContent).toBe("Strike you sold");
      expect.soft($("[data-f=k2]").hidden).toBe(true);
      expect.soft($("label[for=pb-net]").textContent).toBe("You collected, per share");
      expect.soft($("[data-help]").textContent).toBe("The other strike does not move the breakeven.");
      expect.soft(lead()).toBe("How BAC moved after its last 4 reports.");
      type("k1", "49");
      type("net", "0.50");
      expect.soft(lead()).toBe("After 2 of its last 4 reports, BAC fell further than your breakeven is from today's price.");
      pick("kind", "long-call");
      expect.soft($("[data-help]").hidden).toBe(true);
      pick("kind", "condor");
      expect.soft($("[data-f=k2]").hidden).toBe(false);
      expect.soft($("label[for=pb-k2]").textContent).toBe("Call you sold");
    });

    it("a bad box keeps the last good picture, is marked once typing stops, and is cleared at once", () => {
      type("k1", "47");
      settle();
      const good = lead();
      type("net", "60");
      expect.soft(lead()).toBe(good);
      expect.soft(message("net"), "not while the reader is typing").toBe("");
      settle();
      expect.soft(message("net")).toBe(MESSAGES.perShare);
      expect.soft($("#pb-net").getAttribute("aria-invalid")).toBe("true");
      expect.soft($("[data-f=net]").classList.contains("bad")).toBe(true);
      expect.soft($("#pb-price").getAttribute("aria-invalid")).toBe("false");
      type("net", "0.60");
      expect.soft(message("net")).toBe("");
      expect.soft($("#pb-net").getAttribute("aria-invalid")).toBe("false");
      expect.soft(lead()).toBe(good);
    });

    it("an emptied box keeps the picture and says nothing", () => {
      type("price", "");
      settle();
      expect.soft(message("price")).toBe("");
      expect.soft(lead()).toContain("After 2 of its last 4");
    });

    it("asks whether a price over a tenth of the stock's is per share, and keeps the count", () => {
      type("price", "50");
      type("net", "6");
      expect.soft($("[data-hint]").textContent).toBe("Is that per share? A price of 1.50 is typed 1.50, not 150.");
      expect.soft($("[data-hint]").hidden).toBe(false);
      expect.soft(lead()).toContain("After none");
      type("net", "0.5");
      expect.soft($("[data-hint]").hidden).toBe(true);
    });

    it("asks it of a call typed as a contract, and not of the same call typed right", () => {
      pick("stock", "JPM");
      pick("kind", "long-call");
      for (const [name, value] of [["price", "300"], ["expires", "2027-01-15"], ["k1", "305"], ["net", "200"]]) type(name, value);
      expect.soft($("[data-hint]").hidden).toBe(false);
      expect.soft(lead()).toContain("After none");
      type("net", "2.00");
      expect.soft($("[data-hint]").hidden).toBe(true);
      expect.soft(lead()).toContain("After 1 of");
    });

    it("tells a screen reader the question too, once typing stops, and takes it back when it no longer holds", () => {
      const asked = $("[data-asked][role=status]");
      type("price", "50");
      type("net", "6");
      expect.soft(asked.textContent, "still typing").toBe("");
      settle();
      expect.soft(asked.textContent).toBe("Is that per share? A price of 1.50 is typed 1.50, not 150.");
      type("net", "0.5");
      settle();
      expect.soft(asked.textContent).toBe("");
    });

    it("tells a screen reader the sentence once typing stops, not at every key", () => {
      type("price", "50");
      type("k1", "4");
      type("k1", "47");
      expect.soft($("[data-say]").textContent).toBe("");
      settle();
      expect.soft($("[data-say]").textContent).toBe("After none of its last 4 reports did BAC move further than either of your breakevens is from today's price. Past either one, this trade loses at expiration.");
    });

    it("says the answer beside the boxes once there is one, and not for a trade half typed", () => {
      expect.soft($("[data-say]").classList.contains("vh")).toBe(true);
      type("k1", "47");
      settle();
      expect.soft($("[data-say]").classList.contains("vh")).toBe(false);
      expect.soft($("#pb-numbers").contains($("[data-say]"))).toBe(true);
      for (const [name, bad, good] of [["k2", "40", "51"], ["net", "", "0.50"], ["expires", "", "2027-01-15"]]) {
        type(name, bad);
        settle();
        expect.soft($("[data-say]").classList.contains("vh"), `${name} "${bad}": the answer is not this trade's`).toBe(true);
        type(name, good);
        settle();
        expect.soft($("[data-say]").classList.contains("vh")).toBe(false);
      }
      pick("stock", "JPM");
      settle();
      expect.soft($("[data-say]").classList.contains("vh")).toBe(true);
    });

    it("Change it puts the cursor in the first box", () => {
      const scroll = vi.fn();
      $("#pb-numbers").scrollIntoView = scroll;
      $("[data-change]").dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
      expect.soft(document.activeElement).toBe($("#pb-price"));
      expect.soft(scroll).toHaveBeenCalledOnce();
    });
  });

  it("an example left open past its own expiration is still shown, and the date is refused only once a box is touched", () => {
    init(root, { now: () => new Date("2027-01-20T17:00:00Z") });
    expect.soft(lead()).toContain("After 2 of its last 4");
    type("price", "51");
    settle();
    expect.soft(message("expires")).toBe(MESSAGES.past);
  });
});
