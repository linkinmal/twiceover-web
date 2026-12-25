import { describe, expect, it } from "vitest";
import { isTradingDay } from "../../book/trading-days.mjs";
import { addDays } from "../../analysis/time.mjs";
import { monthlyExpiration, openingExample } from "./example.mjs";
import { BAC, STOCKS, TODAY } from "./stocks.fixture.mjs";

describe("the example's expiration", () => {
  it.each([
    ["2026-12-25", 0, "2026-12-18"],
    ["2026-12-25", 1, "2027-01-15"],
    ["2027-01-31", 1, "2027-02-19"],
    ["2027-06-01", 0, "2027-06-17"], // the exchange is closed on Friday 18 June 2027
    ["2027-10-01", 0, "2027-10-15"], // a month that begins on a Friday
  ])("from %s, %i months on: %s", (today, months, day) => expect(monthlyExpiration(today, months)).toBe(day));

  it("opens on the drawn example, with the count the drawing shows", () => {
    const { stock, form, result } = openingExample(STOCKS, TODAY);
    expect.soft(stock).toBe(BAC);
    expect.soft(form.expires).toBe("2027-01-15");
    expect.soft([result.count, result.up, result.down, result.outcome]).toEqual([2, 0, 2, "loses"]);
  });

  it("is a session still to come that reaches the next report, on every day of a year", () => {
    for (let i = 0; i < 366; i++) {
      const today = addDays(TODAY, i);
      const { form, result } = openingExample(STOCKS, today);
      if (!(form.expires > today && isTradingDay(form.expires) && result.state === "count")) expect.soft([today, form.expires, result.state]).toBe("a count");
    }
  });
  it("still opens when the stock it names has left the list", () => {
    expect(openingExample(STOCKS.slice(1), TODAY).result.lead).toContain("BLK");
  });
});
