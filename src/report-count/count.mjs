/**
 * After how many of a stock's last reports its move went further than a trade's breakevens are from today's
 * price (stock-analyst-platform#4764). The one place the count and its sentences are made: a page's script and
 * the Worker both import it. The rules and the words are the PM's and the Designer's, on that issue.
 *
 * Pure: no clock, no DOM, no node: import. The caller passes `today`, the date in New York (`nyDate` in
 * ../analysis/time.mjs). A page's script may not carry the word for a stock's symbol that the rest of this repo
 * uses (ci/content-rules.mjs, BUNDLE_FORBIDDEN), so it is `symbol` here.
 */
import { addDays, isDay } from "../analysis/time.mjs";

export const UNDER_LINE =
  "Each past move is laid on today's price. Options were priced differently before those reports, so this does not say how this trade would have done then. Breakevens apply at expiration.";

const MAKES = "makes money";
const LOSES = "loses";

/**
 * The kinds of trade. `strikes` asks only for the strikes that set a breakeven (the one bought in a debit
 * spread, the one sold in a credit spread, the two sold in a condor); `breakevens` makes the breakevens from
 * them and the net price per share; `above` is what the trade does past its breakeven on the way up, and for a
 * trade with two it is the same past the lower one on the way down.
 */
const up = ([k], n) => [k + n];
const down = ([k], n) => [k - n];
export const KINDS = Object.freeze(
  Object.fromEntries(
    Object.entries({
      "long-call": { strikes: 1, breakevens: up, above: MAKES },
      "long-put": { strikes: 1, breakevens: down, above: LOSES },
      "call-debit": { strikes: 1, breakevens: up, above: MAKES, spread: true },
      "call-credit": { strikes: 1, breakevens: up, above: LOSES, spread: true },
      "put-debit": { strikes: 1, breakevens: down, above: LOSES, spread: true },
      "put-credit": { strikes: 1, breakevens: down, above: MAKES, spread: true },
      straddle: { strikes: 1, two: true, breakevens: ([k], n) => [k - n, k + n], above: MAKES },
      condor: { strikes: 2, two: true, breakevens: ([put, call], n) => [put - n, call + n], above: LOSES, spread: true },
    }).map(([id, kind]) => [id, Object.freeze({ two: false, spread: false, ...kind })]),
  ),
);

/** A stock with no report date: the claim that none was announced is made this long after it was checked. */
const CHECK_HOLDS_DAYS = 14;
/** A company with no announced date may have reported from a week before a year after the oldest of four. */
const DUE_AGAIN_DAYS = 358;
const PER_SHARE_HINT = "Is that per share? A price of 1.50 is typed 1.50, not 150.";

const LIMIT = 1_000_000;
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const dayMonth = (day) => `${Number(day.slice(8))} ${MONTHS[Number(day.slice(5, 7)) - 1]}`;
export const money = (v) => `$${v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

// Prices are compared to the cent and worked in whole millionths of a dollar, so that no sum lands a hair to one
// side of a breakeven it should sit on (100 x 1.1 is 110.00000000000001 in floating point).
const micro = (v) => Math.round(v * 1_000_000);
const cents = (millionths) => Math.round(millionths / 10_000);
const isAmount = (v) => typeof v === "number" && v >= 0.01 && v <= LIMIT;
/** Today's price moved by a percent published to one decimal, in cents, a half rounded up. */
const landing = (price, move) => Math.floor((micro(price) * (1000 + Math.round(move * 10)) + 5_000_000) / 10_000_000);

/** The announced report the moves do not hold yet, or null. */
export function nextReport(stock) {
  const counted = stock.reports.find((r) => !r.pending)?.date;
  return stock.next?.announced && !(counted >= stock.next.date) ? stock.next : null;
}

/** The day of a report that is out, or due by today, and not in the moves yet, or null. */
export function reportNotYetIn(stock, today) {
  const next = nextReport(stock);
  return stock.reports.find((r) => r.pending)?.date ?? (next && today >= next.date ? next.date : null);
}

/**
 * What a trader has to check about the report dates: one or two sentences, or none. The one about a report not in the
 * count, when there is one, is first.
 *
 * On that report's day nobody here knows whether it is out, whatever time the company gave. Once it is, this trade's
 * report is the one after it, whose date is not known unless it was announced (PM, 26 December,
 * stock-analyst-platform#4764).
 */
function notesFor(stock, today) {
  const name = stock.short ?? stock.company;
  const next = nextReport(stock);
  const notIn = reportNotYetIn(stock, today);
  if (notIn) {
    const missing = `The ${dayMonth(notIn)} report is not in this count yet.`;
    // The date after it is announced, and "too-early" checks the trade against that one.
    if (next?.date > notIn) return [missing];
    return [missing, today === notIn ? "If it is already out, check that your options expire after the next one." : "Check that your options expire after the next one."];
  }
  if (next) return [];
  const checkedOn = stock.next?.announced ? null : stock.next?.checkedOn;
  if (stock.reports[3] && today >= addDays(stock.reports[3].date, DUE_AGAIN_DAYS)) {
    return [`${name} may have reported again since ${dayMonth(stock.reports[0].date)}. Check that your options expire after its next report.`];
  }
  if (checkedOn && today <= addDays(checkedOn, CHECK_HOLDS_DAYS)) {
    return [`On ${dayMonth(checkedOn)}, ${name} had not announced its next report date. Check that your options expire after that report.`];
  }
  return ["Check that your options expire after its next report."];
}

/**
 * The result in two parts: `lead` holds the count inside «» so that a page can mark it, `then` says what being
 * past a breakeven means, or that there is nothing to count. `breakevens: true` writes the breakeven prices into
 * the sentence, for a reader who did not see them.
 *
 * @param {ReturnType<typeof countPastMoves>} r
 */
export function words(r, { breakevens = false } = {}) {
  const t = r.symbol;
  const nothing = (lead) => ({ lead, then: "There is nothing to count." });
  switch (r.state) {
    case "no-trade":
      return { lead: `How ${t} moved after its last ${r.total} reports.`, then: `Type ${t}'s price and your trade to see your breakevens over them.` };
    case "expired":
      return nothing("That expiration date has passed.");
    case "check-price":
      return { lead: "Check the price per share.", then: "At that price there is nothing to count." };
    case "too-early":
      return nothing(`Your options expire on ${dayMonth(r.expiration)}, before the move after ${t}'s ${dayMonth(r.nextDate)} report.`);
    case "on-breakeven":
      return nothing(`At ${money(r.price)}, ${t} is exactly on your breakeven.`);
    case "outside":
      return nothing(`At ${money(r.price)}, ${t} is already ${r.price > r.bes[1] ? "above" : "below"} both of your breakevens.`);
    case "no-moves":
      return nothing(`We cannot measure any of ${t}'s last reports yet.`);
    case "count": {
      const of = r.measured < r.total ? `the ${r.measured} ${r.measured === 1 ? "report" : "reports"} we can measure` : `its last ${r.total} reports`;
      const two = r.bes.length === 2;
      const at = breakevens ? ` (${r.bes.map(money).join(" and ")})` : "";
      const yours = two ? `breakevens${at}` : `breakeven${at}`;
      const lead =
        r.count === 0
          ? `After «none» of ${of} ${two ? `did ${t} move further than either of your ${yours} is` : `did ${t} ${r.hi !== null ? "rise" : "fall"} further than your ${yours} is`} from today's price.`
          : `After «${r.count}» of ${of}, ${t} ${two ? "moved" : r.hi !== null ? "rose" : "fell"} further than ${two ? "one of your" : "your"} ${yours} is from today's price${two ? `: ${r.up} up, ${r.down} down` : ""}.`;
      return { lead, then: `${two ? "Past either one" : r.hi !== null ? "Above it" : "Below it"}, this trade ${r.outcome} at expiration.` };
    }
    default:
      return { lead: null, then: null };
  }
}

/** How far a single option is already in the money, for the kinds that are one option. */
const inTheMoney = { "long-call": (price, strike) => price - strike, "long-put": (price, strike) => strike - price };

/**
 * Whether a price per share looks like the price of a contract (PM, 26 December, stock-analyst-platform#4764): over a
 * tenth of the stock's for a spread or a condor, and over a quarter for a single option, less what it is in the money
 * by, since a long-dated option honestly costs more. Not asked of a straddle: a contract's price there is nearly always
 * over the stock's, which is refused, and the question would mostly reach honest long-dated ones.
 */
function looksPerContract(trade, kind, price) {
  const net = micro(trade.net);
  if (kind.spread) return net * 10 > micro(price);
  const deep = inTheMoney[trade.kind];
  return Boolean(deep) && (net - Math.max(0, deep(micro(price), micro(trade.strikes[0])))) * 4 > micro(price);
}

/** The trade's breakevens in cents, lowest first, and what the form of the trade says about them. */
function readTrade(trade, price) {
  if (!Object.hasOwn(KINDS, trade.kind)) return { field: "kind" };
  const kind = KINDS[trade.kind];
  const count = kind.two ? 2 : 1;
  if (trade.breakevens !== undefined) {
    const given = trade.breakevens;
    if (!Array.isArray(given) || given.length !== count || !given.every(isAmount)) return { field: "breakevens" };
    const bes = given.map((b) => cents(micro(b))).sort((a, b) => a - b);
    return count === 2 && bes[0] === bes[1] ? { field: "breakevens" } : { kind, bes, hint: null };
  }
  const { strikes, net } = trade;
  if (!Array.isArray(strikes) || strikes.length !== kind.strikes || !strikes.every(isAmount) || strikes[0] > strikes.at(-1)) return { field: "strikes" };
  if (!(typeof net === "number" && net >= 0 && net <= LIMIT)) return { field: "net" };
  if (!isAmount(price)) return { kind };
  const bes = kind.breakevens(strikes.map(micro), micro(net)).map(cents);
  // A price per share of nothing, or one as large as the stock's, or one that leaves a breakeven at or below zero.
  if (cents(micro(net)) === 0 || micro(net) >= micro(price) || bes.some((b) => b <= 0)) return { kind, bes: null };
  return { kind, bes, hint: looksPerContract(trade, kind, price) ? PER_SHARE_HINT : null };
}

/**
 * @param {object} ask
 * @param {{ symbol: string, company: string, short?: string, missing?: number,
 *   next: { announced: true, date: string, timing: "before the open" | "after the close" | null } | { announced: false, checkedOn?: string },
 *   reports: { date: string, move: number | null, pending?: boolean }[] }} ask.stock one entry of countStocks(), reports newest first
 * @param {string} ask.today YYYY-MM-DD in New York
 * @param {number} [ask.price] today's price, as the trader gives it
 * @param {{ kind: string, strikes?: number[], net?: number, breakevens?: number[] } | null} [ask.trade] none: the stock just
 *   picked. `strikes` and `net` (per share, paid or collected; a condor's put strike first), or the `breakevens`
 * @param {string} [ask.expiration] YYYY-MM-DD
 *
 * `state` is "count" or says why there is none: "no-trade", "invalid" (`fields` names what to fix), "expired",
 * "check-price", "too-early", "on-breakeven", "outside", "no-moves". Each report carries `lands`, today's price
 * moved by it, and `past`, "up" or "down" when that is past a breakeven; the number of those is `count`.
 */
export function countPastMoves({ stock, today, price, trade = null, expiration }) {
  if (!isDay(today)) throw new Error("today: the date in New York, YYYY-MM-DD");
  const out = {
    state: "no-trade",
    symbol: stock.symbol,
    company: stock.company,
    total: stock.reports.length + (stock.missing ?? 0),
    measured: stock.reports.filter((r) => r.move !== null).length,
    reports: stock.reports.map((r) => ({ date: r.date, move: r.move, lands: null, past: null })),
    nextDate: nextReport(stock)?.date ?? null,
    notes: notesFor(stock, today),
    hint: null,
    fields: [],
    price: null,
    expiration: null,
    bes: null,
    lo: null,
    hi: null,
    outcome: null,
    count: null,
    up: null,
    down: null,
  };
  const done = (state) => {
    out.state = state;
    const { lead, then } = words(out);
    return Object.assign(out, { lead, then, sentence: lead && `${lead} ${then}`.replace(/[«»]/g, "") });
  };
  if (!trade) return done("no-trade");

  const read = readTrade(trade, price);
  if (!isAmount(price)) out.fields.push("price");
  if (read.field) out.fields.push(read.field);
  if (!isDay(expiration)) out.fields.push("expiration");
  if (out.fields.length) return done("invalid");
  out.price = cents(micro(price)) / 100;
  out.expiration = expiration;

  if (expiration < today) return done("expired");
  if (!read.bes) return done("check-price");
  const { kind, bes } = read;
  out.bes = bes.map((b) => b / 100);
  out.hint = read.hint;

  // The trade meets the report only if it lasts to the session that ends the move: the report's day before the
  // open, the next session after the close, or when the company gave no time. Options expire on sessions, so
  // "the next session or later" is "after that day".
  const next = nextReport(stock);
  if (next && (next.timing === "before the open" ? expiration < next.date : expiration <= next.date)) return done("too-early");

  const now = cents(micro(price));
  if (bes.includes(now)) return done("on-breakeven");
  if (kind.two && (now < bes[0] || now > bes[1])) return done("outside");

  const lo = kind.two || bes[0] < now ? bes[0] : null;
  const hi = kind.two ? bes[1] : bes[0] > now ? bes[0] : null;
  Object.assign(out, { lo: lo && lo / 100, hi: hi && hi / 100, outcome: kind.two || hi !== null ? kind.above : kind.above === MAKES ? LOSES : MAKES });
  if (!out.measured) return done("no-moves");

  for (const r of out.reports) {
    if (r.move === null) continue;
    const lands = landing(price, r.move);
    r.lands = lands / 100;
    r.past = hi !== null && lands > hi ? "up" : lo !== null && lands < lo ? "down" : null;
  }
  out.up = out.reports.filter((r) => r.past === "up").length;
  out.down = out.reports.filter((r) => r.past === "down").length;
  out.count = out.up + out.down;
  return done("count");
}
