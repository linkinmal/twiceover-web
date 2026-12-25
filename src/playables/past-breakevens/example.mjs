/**
 * The example the page opens on (definition.md, "The opening example"). For the build only: it reads the exchange
 * calendar, which the page's script does not need. The price and the trade are made up; the moves are the stock's own.
 * Its expiration is worked out from the day of the build, because the site is built every day and a fixed date would
 * one morning open the page on "that date has passed".
 */
import { NYSE_CLOSED } from "../../book/trading-days.mjs";
import { addDays } from "../../analysis/time.mjs";
import { readForm } from "./form.mjs";

const SYMBOL = "BAC";
const TRADE = { kind: "condor", price: "50.00", k1: "49", k2: "51", net: "0.50" };

/** The monthly expiration `months` after the month of `today`: the third Friday, or the day before when it is a holiday. */
export function monthlyExpiration(today, months) {
  const first = new Date(Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 1 + months, 1));
  const friday = addDays(first.toISOString().slice(0, 10), ((12 - first.getUTCDay()) % 7) + 14);
  return NYSE_CLOSED.has(friday) ? addDays(friday, -1) : friday;
}

export function openingExample(stocks, today) {
  const stock = stocks.find((s) => s.symbol === SYMBOL) ?? stocks[0];
  for (let months = 0; ; months++) {
    const form = { ...TRADE, expires: monthlyExpiration(today, months) };
    if (form.expires <= today) continue;
    const { trade, result } = readForm(form, { stock, today });
    if (result.state !== "too-early") return { stock, form, trade, result };
  }
}
