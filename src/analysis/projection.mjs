/**
 * "Our projection": the one price, about three months out, as the app's one-page Outlook gives it (ADR 1201
 * Amendment 3, stock-analyst-platform#4594). Pure: no file, clock or network.
 *
 * In a record it is one of three things. With a price: the app's word, prices, percentage, reason and condition, each
 * copied and none worked out here. A split, where the app's two answers disagree at three months: that, its date, and
 * nothing else of either answer, because the record is public. Empty: no price to show, for any other cause.
 */
import { barredReason, contactReason } from "./barred.mjs";
import { Fault } from "./fault.mjs";
import { isDay, nyDate } from "./time.mjs";

/** The app's five words. */
export const CALL_WORDS = Object.freeze(["Bullish", "Slightly bullish", "Neutral", "Slightly bearish", "Bearish"]);

/** 63 trading days, in calendar days. */
const FEWEST_DAYS = 85;
const MOST_DAYS = 100;

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const squash = (s) => String(s ?? "").replace(/\s+/g, " ").trim();
const refuse = (why) => {
  throw new Fault(why);
};
/** "$1,235", "$48.75": the app's own digits, with the separators its page prints. */
const dollars = (v) => {
  const [whole, cents] = String(v).split(".");
  return `$${whole.replace(/\B(?=(?:\d{3})+$)/g, ",")}${cents === undefined ? "" : `.${cents}`}`;
};

/** The app prints "Mar 30" with no year: the day about three months after the analysis. */
function dateOf(printed, asOf) {
  const m = new RegExp(`\\b(${MONTHS.join("|")}) (\\d{1,2})\\b`).exec(squash(printed));
  const made = nyDate(asOf);
  const year = Number(made.slice(0, 4));
  const day = m && [year, year + 1].map((y) => `${y}-${String(MONTHS.indexOf(m[1]) + 1).padStart(2, "0")}-${m[2].padStart(2, "0")}`).find((d) => isDay(d) && d > made);
  const days = day ? (Date.parse(day) - Date.parse(made)) / 86_400_000 : 0;
  return days >= FEWEST_DAYS && days <= MOST_DAYS ? day : refuse("the Outlook's date on the page is not one about three months out");
}

/**
 * @param {{ frame: object, shown: object | null, asOf: string, values: object[], leave: (why: string, text: string) => void }} o
 *   `shown` is the one page as the browser read it (scripts/analysis/browser.mjs). `leave` takes the reason a price is
 *   not carried, and the text it is about, which no log is given.
 * @returns {object} the record's projection without its `expiresAt`; empty when there is no price to show
 */
export function projectionOf({ frame, shown, asOf, values, leave }) {
  const { page, base, outlook: reads = [] } = frame.payload ?? {};
  // The app is then showing something these pages were not built for.
  if (!page) return reads.some((h) => h.projection) ? refuse("the response has a projected price and no one-page Outlook") : {};
  if (!shown) refuse("the response has a one-page Outlook and the page shows none");

  if (page.split) {
    // Not sent to a Free analysis today. The page's sentence for a split would not be the true one.
    if (page.split.turnsOnReport) return leave("its two answers part on the next report, and there is no sentence for that here", ""), {};
    const line = /No price for (\w{3} \d{1,2})\b/.exec(squash(shown.reason));
    // After a split the app can also print a 2-week price: only the sentence names the 3-month date.
    return { split: true, date: dateOf(line?.[1], asOf) };
  }

  const { call, prices } = page;
  if (!call || !prices?.mid) return squash(shown.missing) ? {} : refuse("the response has no 3-month price and the page does not say so");
  const read = reads.find((h) => h.horizon === "mid") ?? {};
  const thesis = read.thesis ?? "";
  const condition = read.note ?? "";
  const said = `${thesis} | ${condition}`;
  if (!thesis.trim() || !condition.trim()) return leave("it has no reason or no condition to show beside its price", said), {};
  const why = contactReason(thesis) ?? contactReason(condition) ?? barredReason(`${thesis} ${condition}`, values, [...(read.citations ?? []), ...(read.thesisCitations ?? [])]);
  if (why) return leave(why, said), {};

  const part = (heading) => (shown.parts ?? []).find((p) => squash(p.heading).startsWith(heading))?.paragraphs?.map(squash) ?? [];
  const reason = part("Why");
  const onPage = {
    "its word": [shown.word, call.word],
    "the price it starts from": [shown.from, dollars(page.from)],
    "the projected price": [shown.price, dollars(prices.mid)],
    "the percentage": [shown.percent, call.percent],
    "the reason": [reason.join(" "), thesis],
    "the condition": [part("What would prove it wrong").join(" "), condition],
  };
  for (const [what, [got, want]] of Object.entries(onPage)) if (squash(got) !== squash(want)) refuse(`the page does not print ${what} as the response has it (outlook)`);

  const projection = {
    word: call.word,
    percent: call.percent,
    from: dollars(page.from),
    // The day of the starting price, not of the analysis: one made on a Saturday starts from Thursday's close.
    fromDay: base?.priceAt?.kind === "close" ? base.priceAt.date : base?.priceAt?.asOf ? nyDate(base.priceAt.asOf) : null,
    price: dollars(prices.mid),
    date: dateOf(shown.by, asOf),
    reason,
    condition: squash(condition),
    wrong: call.wrong ? { side: call.wrong.side, price: call.wrong.price } : null,
  };
  const fault = shapeFault(projection);
  return fault ? refuse(`the projection in the response ${fault}`) : projection;
}

const PRICE = /^\$\d[\d,]*(?:\.\d{1,4})?$/;
const PERCENT = /^(?:[+−]\d[\d,]*(?:\.\d+)?%|No change)$/;
const isText = (v) => typeof v === "string" && v.trim() !== "";

/** Why these are not a price's fields, or null. */
function shapeFault(p) {
  if (!CALL_WORDS.includes(p.word)) return "has a word that is not one of the app's five";
  if (![p.from, p.price].every((v) => PRICE.test(v ?? ""))) return "has a price that is not one";
  if (!PERCENT.test(p.percent ?? "")) return "has a percentage that is not one";
  if (!isDay(p.fromDay) || !isDay(p.date) || p.fromDay >= p.date) return "has a date that is not one";
  if (!Array.isArray(p.reason) || !p.reason.length || !p.reason.every(isText) || !isText(p.condition)) return "has no reason or no condition";
  if (p.wrong !== null && !(["above", "below"].includes(p.wrong?.side) && /^\d[\d,]*(?:\.\d{1,4})?$/.test(p.wrong.price ?? ""))) return "has a close that would prove it wrong, and it is not one";
  return null;
}

/** Why a record's projection may not be drawn, or null (records.mjs). */
export function projectionFault(p) {
  const fields = Object.keys(p);
  if (!fields.length) return null;
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/.test(p.expiresAt ?? "") || Number.isNaN(Date.parse(p.expiresAt))) return "does not say when it comes off";
  if (p.split !== undefined) return p.split === true && isDay(p.date) && fields.length === 3 ? null : "is a split that holds more or less than its date";
  return shapeFault(p);
}
