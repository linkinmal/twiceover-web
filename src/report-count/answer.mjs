/**
 * The count as one block of text, for a reader who is not on the page (stock-analyst-platform#4764). The count
 * and its sentence are count.mjs's. Without the figures, nothing here is worked out from a price of ours: the
 * trader's own distances, the report days from the companies' filings, and a link.
 *
 * What comes in is not trusted, and none of its text goes back out: a refusal is a fixed sentence.
 */
import { PAST_REPORTS_FIGURES_ON } from "../config.mjs";
import { KINDS, UNDER_LINE, countPastMoves, money, nextReport, reportNotYetIn, words } from "./count.mjs";
import { countStocks } from "./stocks.mjs";

const FIELDS = ["breakevens", "expiration", "price", "stock", "trade"];
const WHAT_IT_TAKES = "This takes five things and no others: the stock, today's price, the kind of trade, its breakevens and the expiration.";
const BAD = {
  price: "Today's price is a number above 0 and at most 1,000,000.",
  breakevens: "A long straddle and an iron condor take two different breakevens and every other trade one, each above 0 and at most 1,000,000.",
  expiration: "The expiration is a real date, written YYYY-MM-DD.",
};

const SHORT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const LONG_MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const dayMonth = (day, names = SHORT_MONTHS) => `${Number(day.slice(8))} ${names[Number(day.slice(5, 7)) - 1]}`;
const COUNT_WORDS = ["no", "one", "two", "three", "four"];

/** "13 Oct, 14 Jul, 14 Apr and 13 Jan 2026": a year is written after the last date of it. */
function days(dates) {
  const each = dates.map((d, i) => (dates[i + 1]?.slice(0, 4) === d.slice(0, 4) ? dayMonth(d) : `${dayMonth(d)} ${d.slice(0, 4)}`));
  return each.length > 1 ? `${each.slice(0, -1).join(", ")} and ${each.at(-1)}` : each[0];
}

const refuse = (text) => ({ ok: false, text });

/**
 * @param {unknown} input `{ stock, price, trade, breakevens, expiration }`, `trade` one of the KINDS
 * @param {{ today: string, link: string, figures?: boolean, stocks?: ReturnType<typeof countStocks> }} opts
 *   `today` is the date in New York, `link` the page's address
 * @returns {{ ok: boolean, text: string }}
 */
export function answerFor(input, { today, link, figures = PAST_REPORTS_FIGURES_ON, stocks = countStocks() }) {
  if (!input || typeof input !== "object" || Array.isArray(input) || Object.keys(input).sort().join() !== FIELDS.join()) return refuse(WHAT_IT_TAKES);
  const stock = stocks.find((s) => s.symbol === input.stock);
  if (!stock) return refuse(`That stock is not covered. Covered: ${stocks.map((s) => s.symbol).join(", ")}.`);
  if (typeof input.trade !== "string" || !Object.hasOwn(KINDS, input.trade)) return refuse(`The kind of trade is one of: ${Object.keys(KINDS).join(", ")}.`);
  if (!Array.isArray(input.breakevens)) return refuse(BAD.breakevens);

  // Without the figures the moves are not handed to the count at all, so none can reach the answer. It then
  // stops at "no-moves" exactly where there would have been a count.
  const asked = figures ? stock : { ...stock, reports: stock.reports.map((r) => ({ ...r, move: null })) };
  const r = countPastMoves({ stock: asked, today, price: input.price, expiration: input.expiration, trade: { kind: input.trade, breakevens: input.breakevens } });
  if (r.state === "invalid") return refuse(r.fields.map((f) => BAD[f]).join(" "));

  const answered = figures ? r.state === "count" : r.state === "no-moves";
  if (!answered) return { ok: true, text: `${r.sentence}\n${link}` };

  if (figures) {
    const { lead, then } = words(r, { breakevens: true });
    const moves = r.reports.map((x) => `${dayMonth(x.date)} ${x.date.slice(0, 4)}: ${x.move === null ? "not shown" : `${x.move > 0 ? "+" : ""}${x.move.toFixed(1)}%`}.`);
    return { ok: true, text: [`${lead} ${then}`.replace(/[«»]/g, ""), moves.join(" "), ...r.notes, UNDER_LINE, link].join("\n") };
  }

  const from = (b) => `${money(b)}, ${Math.abs((b / r.price - 1) * 100).toFixed(1)}% ${b < r.price ? "below" : "above"}`;
  const distances =
    r.bes.length === 2
      ? `Your breakevens are ${from(r.bes[0])} today's price, and ${from(r.bes[1])} it. Past either one, this trade ${r.outcome} at expiration.`
      : `Your breakeven is ${from(r.bes[0])} today's price. ${r.hi !== null ? "Above" : "Below"} it, this trade ${r.outcome} at expiration.`;
  const next = nextReport(stock);
  // There is no count here, so a report that is out is not "missing from the count": it is not one of those listed.
  const out = reportNotYetIn(stock, today);
  const when = next && today < next.date ? [`${stock.symbol} reports on ${dayMonth(next.date, LONG_MONTHS)}${next.timing ? `, ${next.timing}` : ""}.`] : out ? [] : r.notes;
  const dates = stock.reports.filter((x) => !x.pending).map((x) => x.date);
  const list = `The last ${COUNT_WORDS[dates.length]} ${stock.symbol} reports we have were on ${days(dates)}.`;
  // What to check about it comes after it: before the list, "the next one" would point at nothing.
  const after = out ? [`The ${dayMonth(out, LONG_MONTHS)} report is not one of them yet.`, ...r.notes.slice(1)] : [];
  return { ok: true, text: [distances, [...when, list, ...after].join(" "), `See how far it moved after each one: ${link}`].join("\n") };
}
