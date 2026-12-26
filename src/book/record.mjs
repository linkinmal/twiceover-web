/**
 * The book's public record (stock-analyst-platform#4707): the data file's contract, what the page shows when
 * (by the rule in rule.mjs), and the words each row is shown with.
 *
 * The data file is src/data/book.json. Growth's desk writes it from its private ledger
 * (stock-analyst-platform ai-team/growth/book/ledger.json): `rows` are ledger rows, copied whole, and
 * `waiting` is the fill date of every ledger row not yet copied. This repo is public, so a row is copied
 * only once it is due. The build enforces the rule again on its own clock: `publicRows` decides what the page
 * renders, and a row that is not due is not rendered, whatever the file says.
 *
 * `score` is the book's figure against the S&P 500, one point a day: two figures per $100 and counts of trades,
 * never a price, a size or an account figure. It is in the file whether or not the record is switched to same-day:
 * /potato shows it (stock-analyst-platform#4776), and /book only from the switch. `sameDayFrom` is written from its day.
 *
 * The schema is strict. A key the contract does not name (a size, an order number, an account figure)
 * fails the build, so nothing private reaches the page by being copied along with a row.
 */
import { z } from "zod";
import { isIsoDay } from "./trading-days.mjs";
import { dueDate, isDue, isSameDayFill, moment, switchProblems } from "./rule.mjs";

export { DELAY_TRADING_DAYS, dueDate, isDue, newYorkMoment, sameDayOn } from "./rule.mjs";
/** The day the record opened. Trades closed before it are not in it. */
export const RECORD_OPENED = "2026-12-02";

const day = z.string().refine(isIsoDay, "a YYYY-MM-DD day");
const price = z.number().finite().positive();
const point = z.tuple([day, price]);
// A share class comes with a space or a dot ("XYZ B"). It is shown, with no analysis link.
const ticker = z.string().regex(/^[A-Z]{1,6}([ .][A-Z])?$/);
const KINDS = ["bull call", "bear put", "bull put", "bear call", "iron condor", "shares"];
const CONDOR = "iron condor";

export const RowSchema = z
  .object({
    date: day,
    t: ticker,
    event: z.enum(["entry", "add", "adjust", "exit", "roll"]),
    kind: z.enum(KINDS).nullable().optional(),
    lo: price.optional(),
    hi: price.optional(),
    // An iron condor's four strikes, ascending: long put, short put, short call, long call. It has no lo or hi.
    strikes: z.array(price).length(4).optional(),
    exp: day.optional(),
    unit: z.number().finite().nonnegative().optional(),
    target: price.optional(),
    targetPct: z.number().finite().optional(),
    exit: z.object({ op: z.enum(["<", ">"]), level: price }).strict().optional(),
    analysis: day.optional(),
    near: point.optional(),
    mid: point.optional(),
    far: point.optional(),
    public: day.optional(),
    out: z.number().finite().nonnegative().optional(),
    in: z.number().finite().nonnegative().optional(),
    entered: day.optional(),
    result: z.number().finite().optional(),
    pctOfRisk: z.number().finite().optional(),
    reason: z.enum(["target"]).nullable().optional(),
    carriedIn: z.boolean().optional(),
    outCarriedIn: z.boolean().optional(),
    byHand: z.boolean().optional(),
    paid: z.boolean().optional(),
    received: z.boolean().optional(),
    // The rest of a position the record already began to close.
    rest: z.boolean().optional(),
    // On an exit or a roll: the position was adjusted before it closed, so `in` is its cost or credit after
    // the adjustment, not an entry price.
    adjusted: z.boolean().optional(),
    // A second row of the same stock, day and event.
    n: z.number().int().min(2).optional(),
  })
  .strict()
  .superRefine((r, ctx) => {
    const need = (keys, why) => {
      for (const k of keys) if (r[k] == null) ctx.addIssue({ code: z.ZodIssueCode.custom, message: `${r.t} ${r.date} ${r.event}: ${k} is required ${why}` });
    };
    // Only what every desk row carries. A structure, levels or a projection the desk could not read are
    // absent, and the page says less; one thin row must not stop every row from reaching the page.
    if (r.event !== "exit") need(r.kind ? ["unit"] : ["unit", "paid"], r.kind ? `on an ${r.event}` : `on an ${r.event} with no analysis read`);
    if (r.event === "adjust") need(["in", "entered"], "on an adjustment");
    if (r.event === "roll") need(["out"], "on a roll");
    if (r.event === "roll" && r.in != null) need(["result"], "on a roll with an entry price");
    if (r.event === "exit" && r.in != null) need(["out", "entered", "result"], "on an exit with an entry price");
    if (r.event === "exit" && r.in == null && !r.carriedIn) need(["in"], "on an exit not carried in");
    if (r.event === "exit" && !r.carriedIn && r.entered != null && r.entered < RECORD_OPENED) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: `${r.t} ${r.date}: entered ${r.entered}, before the record opened, but not marked carriedIn` });
    }
    if (r.lo != null && r.hi != null && !(r.lo < r.hi)) ctx.addIssue({ code: z.ZodIssueCode.custom, message: `${r.t} ${r.date}: lo must be under hi` });
    const issue = (message) => ctx.addIssue({ code: z.ZodIssueCode.custom, message: `${r.t} ${r.date}: ${message}` });
    if (r.strikes != null && r.kind !== CONDOR) issue("strikes belong only to an iron condor");
    if (r.kind === CONDOR) {
      if (r.lo != null || r.hi != null) issue("an iron condor has strikes, not lo and hi");
      if (r.strikes == null && ["entry", "roll", "exit"].includes(r.event)) issue(`strikes are required on an iron condor ${r.event}`);
      const [lp, sp, sc, lc] = r.strikes ?? [];
      if (r.strikes != null && !(lp < sp && sp <= sc && sc < lc)) issue("an iron condor's strikes run long put < short put <= short call < long call");
    }
  });

const count = z.number().int().nonnegative();
/**
 * One day of the score: dollars made or lost per $100 put at risk (`per100`), the S&P 500 for the same dollars and
 * days (`spx`), and how many trades that counts: opened, won, lost, still open, and `before`, the closes of
 * positions opened before the record, which the figure leaves out. No price, size or account figure.
 */
const ScoreSchema = z
  .object({ date: day, per100: z.number().finite(), spx: z.number().finite(), trades: count, up: count, down: count, open: count, before: count })
  .strict()
  .refine((p) => p.up + p.down + p.open <= p.trades, "a score point counts more won, lost and open trades than trades");

export const BookSchema = z
  .object({
    opened: z.literal(RECORD_OPENED),
    asOf: day,
    waiting: z.array(day),
    rows: z.array(RowSchema),
    sameDayFrom: day.optional(),
    sameDayUntil: day.optional(),
    score: z.array(ScoreSchema).optional(),
  })
  .strict()
  .superRefine((b, ctx) => {
    for (const d of [...b.waiting, ...b.rows.map((r) => r.date)]) {
      if (d < b.opened) ctx.addIssue({ code: z.ZodIssueCode.custom, message: `${d} is before the record opened (${b.opened})` });
    }
    const issue = (message) => ctx.addIssue({ code: z.ZodIssueCode.custom, message });
    for (const d of b.waiting) {
      if (d > b.asOf) issue(`waiting holds ${d}, after the file was written (${b.asOf})`);
    }
    const bad = switchProblems(b);
    bad.forEach(issue);
    if (bad.length) return;
    if (b.sameDayFrom != null && b.sameDayFrom > b.asOf) issue(`sameDayFrom ${b.sameDayFrom} is after the file was written (${b.asOf}); it is written from that day`);
    // The row's own `public` is what the desk wrote: ten trading days on, or the fill day under the switch. A
    // third day means the desk's calendar and the site's have parted.
    for (const r of b.rows) {
      const ten = dueDate(r.date);
      if (r.public != null && r.public !== ten && !(isSameDayFill(r.date, b) && r.public === r.date)) {
        issue(`${r.t} ${r.date}: the file says public on ${r.public}, the site's calendar says ${ten}`);
      }
    }
    (b.score ?? []).forEach((p, i) => {
      if (p.date < b.opened || p.date > b.asOf) issue(`the score has a point for ${p.date}, outside the record`);
      if (i > 0 && !(b.score[i - 1].date < p.date)) issue(`the score's points run oldest first, one a day: ${p.date}`);
    });
  });

/** Throws on a switch day that moved after it was published, or one already past before it was. Says the fix. */
function refuseSwitchDay({ sameDayFrom: from, rows }, today, shown) {
  if (from == null) return;
  if (shown != null) {
    if (from === shown) return;
    throw new Error(`the published record switched on ${shown} and ledger.json says sameDayFrom ${from}: the day does not change once published. Nothing was written. Put "sameDayFrom": "${shown}" back. To return to ten days, keep it and add sameDayUntil.`);
  }
  if (from >= today) return;
  // A row the desk already marked public on its own day, under the date being corrected, would fail the contract.
  const marked = [...new Set(rows.filter((r) => r.public === r.date && r.date < today).map((r) => r.date))];
  const also = marked.length ? ` Also delete "public" from the ledger rows filled on ${marked.join(", ")}: it says their own day, which the new date does not.` : "";
  throw new Error(`ledger.json says sameDayFrom ${from}, before today (${today} in New York), and the published record is not switched yet: this would release every waiting trade, which cannot be undone. Nothing was written. To switch today, set "sameDayFrom": "${today}"; to switch later, set that day.${also}`);
}

/**
 * The data file Growth's ledger produces at New York moment `at`: every due row, copied whole but for who placed
 * it, and the fill date of every row still waiting out its ten days. This is the copy step. It uses the same
 * calendar and the same rule as the page, so a row that is not due never reaches the file, and so never reaches
 * this public repository.
 *
 * The file carries the score's points to the last close, on ten days too: a point names no trade, and Growth tells the
 * same figure in public each week (stock-analyst-platform#4776). From the switch day it also carries the switch, and a
 * row filled today is then left out altogether until 16:00: it is not "waiting".
 *
 * Switching releases every waiting row, and nothing published here can be taken back. So the first publish with a
 * switch takes a `sameDayFrom` of that New York day, or a later one, which releases nothing yet; an earlier one is
 * refused as mistyped. After it, the published date stands and a different one is refused.
 * @param {{opened: string, rows: object[], sameDayFrom?: string, sameDayUntil?: string}} ledger
 * @param {string | {day: string, afterClose: boolean}} at  a bare day is read as before that day's close
 * @param {object[]} [score]  the points of the ledger's score.json, oldest first
 * @param {object} [published]  the data file as it stands, to refuse a ledger that has lost or moved the switch, or
 *   a score that has lost a published day; without it, this is a first publish
 */
export function bookFile(ledger, at, score = [], published) {
  const now = moment(at);
  const bad = switchProblems(ledger);
  if (bad.length) throw new Error(`the ledger's switch does not read: ${bad.join("; ")}`);
  if (published?.sameDayFrom != null && ledger.sameDayFrom == null) {
    throw new Error("the published record is switched to same-day and this ledger is not: a stale ledger would take down rows already shown");
  }
  refuseSwitchDay(ledger, now.day, published?.sameDayFrom);
  // A record gone back to ten days holds rows. Dropping or moving `sameDayUntil` must not publish them at once.
  if (published?.sameDayUntil != null && ledger.rows.some((r) => isDue(r.date, now, ledger) && !isDue(r.date, now, published))) {
    const said = ledger.sameDayUntil == null ? "has no sameDayUntil" : `says sameDayUntil ${ledger.sameDayUntil}`;
    throw new Error(`the published record went back to ten days on ${published.sameDayUntil} and ledger.json ${said}: this would release trades still waiting out their ten days, which cannot be undone. Nothing was written. Put "sameDayUntil": "${published.sameDayUntil}" back.`);
  }
  const switched = ledger.sameDayFrom != null && now.day >= ledger.sameDayFrom;
  const rows = ledger.rows.filter((r) => isDue(r.date, now, ledger)).map(({ byHand: _, ...row }) => row);
  const waiting = ledger.rows.filter((r) => isTrade(r) && !isDue(r.date, now, ledger) && !(switched && isSameDayFill(r.date, ledger))).map((r) => r.date);
  const file = { opened: ledger.opened, asOf: now.day, waiting, rows };
  if (switched) {
    file.sameDayFrom = ledger.sameDayFrom;
    if (ledger.sameDayUntil != null) file.sameDayUntil = ledger.sameDayUntil;
  }
  // Copied whole, as rows are: a key the contract does not name stops the file.
  const points = score.filter((p) => p.date < now.day || (p.date === now.day && now.afterClose));
  if (points.length) file.score = points;
  const lost = (published?.score ?? []).map((p) => p.date).filter((d) => !file.score?.some((p) => p.date === d));
  if (lost.length) {
    throw new Error(`the published score has ${lost.join(", ")} and this one does not: a missing or stale score.json would take down days already shown`);
  }
  parseBook(file);
  return file;
}

/** Parse and check the data file. Throws, naming every problem, when it does not meet the contract. */
export function parseBook(data) {
  const r = BookSchema.safeParse(data);
  if (!r.success) throw new Error(`src/data/book.json does not meet the contract:\n${r.error.issues.map((i) => `  ${i.path.join(".")}: ${i.message}`).join("\n")}`);
  return r.data;
}

/** An add to a position, or a leg of it moved, is told, and is not a second trade. */
export const isTrade = (row) => row.event !== "add" && row.event !== "adjust";

/**
 * The rows the page shows at `at` (a New York moment, or a bare day read as before its close): due ones only,
 * newest first. Within a day the ledger's order is reversed, so the later order of the day comes first (an entry
 * sits above the exit it followed).
 */
export function publicRows(book, at) {
  return book.rows
    .map((row, i) => ({ row, i }))
    .filter(({ row }) => isDue(row.date, at, book))
    .sort((a, b) => (a.row.date === b.row.date ? b.i - a.i : a.row.date < b.row.date ? 1 : -1))
    .map(({ row }) => row);
}

/**
 * The trades waiting out their ten days at `at`: every `waiting` date, and any row in the file that is not yet
 * due. An add or an adjustment is not a second trade, so neither is counted, and neither is a same-day row
 * before its close. `next` is the earliest day one of them joins the record (null when none wait).
 */
export function waitingTrades(book, at) {
  const dates = [...book.waiting, ...book.rows.filter((r) => isTrade(r) && !isDue(r.date, at, book) && !isSameDayFill(r.date, book)).map((r) => r.date)];
  const dues = dates.map((d) => dueDate(d, book)).sort();
  return { count: dates.length, next: dues[0] ?? null, asOf: book.asOf };
}

/**
 * The page's one waiting sentence. The count is true on the day the file was written (`asOf`); a waiting trade
 * already due on the build's day is said to be due, never given a date in the past.
 */
export function waitingText({ count, next, asOf }, today, shown = 0) {
  if (count === 0) return `No trades were waiting on ${longDate(asOf)}.`;
  const n = `${count} trade${count === 1 ? "" : "s"}`;
  const which = shown === 0 ? "first" : "next";
  const when = next > today ? `The ${which} joins the record on ${longDate(next)}.` : `The ${which} is due and joins the record with the next update.`;
  return `On ${longDate(asOf)}, ${n} ${count === 1 ? "was" : "were"} waiting. ${when}`;
}

// ---------------------------------------------------------------------------------------------
// Words
// ---------------------------------------------------------------------------------------------

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTHS_LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** "16 Dec 2026". */
export const shortDate = (d) => `${Number(d.slice(8))} ${MONTHS[Number(d.slice(5, 7)) - 1]} ${d.slice(0, 4)}`;
/** "16 December 2026". */
export const longDate = (d) => `${Number(d.slice(8))} ${MONTHS_LONG[Number(d.slice(5, 7)) - 1]} ${d.slice(0, 4)}`;

/** "$4.50", "$120". Two decimals unless the figure is whole. */
export function usd(n) {
  const r = Math.round(n * 100) / 100;
  return "$" + (Number.isInteger(r) ? String(r) : r.toFixed(2));
}

/** "+$1.50" or "−$1.50" (a true minus sign). */
export const signedUsd = (n) => (n < 0 ? "−" : "+") + usd(Math.abs(n));

/** A debit structure is paid for; a credit one is received. An iron condor is always a credit. */
export const isDebit = (kind) => kind === "bull call" || kind === "bear put" || kind === "shares";

/**
 * The desk's rule for a row (book-desk.mjs `isDebit`): a spread's structure decides; for shares, or with no
 * structure, `paid: false` says the position was sold.
 */
export const rowIsDebit = (row) => (row.kind && row.kind !== "shares" ? isDebit(row.kind) : row.paid !== false);

/** What the page calls the position's structure in a sentence: "spread" or "iron condor". */
const structureNoun = (row) => (row.kind === CONDOR ? "iron condor" : "spread");

/** "Sep 2027 60/70 call spread", "Mar 2027 40/45/60/65 iron condor", "Shares". */
export function structureText(row) {
  if (row.kind === "shares") return "Shares";
  const month = row.exp ? `${MONTHS[Number(row.exp.slice(5, 7)) - 1]} ${row.exp.slice(0, 4)} ` : "";
  if (row.kind === CONDOR) return row.strikes ? `${month}${row.strikes.join("/")} iron condor` : "";
  if (!row.kind || row.lo == null || row.hi == null) return "";
  const side = row.kind.endsWith("call") ? "call" : "put";
  return `${month}${row.lo}/${row.hi} ${side} spread`;
}

/** The analysis's link for a ticker: the site's own /go/try, tagged so the record's visits can be counted. */
export const analysisHref = (t) => (/^[A-Z]{1,6}$/.test(t) ? `/go/try?ticker=${t}&utm_source=site&utm_medium=book&utm_campaign=record&at=record` : null);

/** "Entry", "Added", "Adjusted", "Exit", "Roll". */
export const eventLabel = (row) => ({ entry: "Entry", add: "Added", adjust: "Adjusted", exit: "Exit", roll: "Roll" })[row.event];

const beforeRecord = (what) => `${what} was opened before the record opened on ${longDate(RECORD_OPENED)}.`;

/**
 * The sentence about the price of one unit at entry (on a roll, of the new position; on an add, of what was added;
 * on an adjustment, the position's cost now against before).
 */
export function entryPriceText(row) {
  const outside = row.carriedIn && (row.event === "add" || row.event === "adjust") ? ` ${beforeRecord("The position")}` : "";
  if (row.event === "adjust") {
    const what = row.kind === "shares" ? "The position was changed. The shares now stand" : `Part of the position was changed. ${row.kind ? `The book now holds this ${structureNoun(row)}` : "It now stands"}`;
    const cost = rowIsDebit(row) ? `at a cost of ${usd(row.unit)}` : `for a credit of ${usd(row.unit)}`;
    return `${what} ${cost} ${row.kind === "shares" ? "a share" : "a unit"}; before, ${usd(row.in)}.${outside}`;
  }
  // No row says who placed or picked it. A row with no structure read here says no analysis is shown.
  const none = row.kind ? "" : " No analysis is shown for it.";
  const per = row.kind === "shares" ? "a share" : "a unit";
  if (row.event === "add") {
    // The desk measures a later close against the entry, so every add says its own price is left out.
    const later = `${none} A later result does not use this price.${outside}`;
    const what = !row.kind ? "Added" : row.kind !== "shares" ? `Added more of this ${structureNoun(row)}` : rowIsDebit(row) ? "Added more shares" : "Sold more shares short";
    return `${what} at ${usd(row.unit)} ${per}.${later}`;
  }
  const paid = rowIsDebit(row);
  const verb = paid ? "Paid" : row.kind === "shares" ? "Sold short at" : "Received";
  return `${verb} ${usd(row.unit)} ${per}.${none}`;
}

const r2 = (n) => Math.round(n * 100) / 100;

/**
 * A spread's figures at expiry, for one unit (per share of the spread), as the desk computes them (book-desk.mjs
 * `spreadMath`). A vertical: debit, the most it can lose is the price paid; credit, the most it can gain is the
 * credit; one breakeven. An iron condor, always a credit: the most it can gain is the credit, the most it can lose
 * is the wider wing less the credit, and it has two breakevens, `breakevens`, low then high. Null for shares, a
 * trade by hand, or a row with no strikes. Throws when the price does not fit the spread's width (for a condor, its
 * wider wing), which a real fill cannot do.
 */
export function spreadMath(row) {
  if (row.event === "add" || row.event === "adjust" || row.byHand || !row.kind || row.kind === "shares") return null;
  if (row.kind === CONDOR) {
    if (row.strikes == null) return null;
    const [lp, sp, sc, lc] = row.strikes;
    const width = Math.max(sp - lp, lc - sc);
    const u = row.unit;
    if (!(u > 0 && u < width)) throw new Error(`${row.t} ${row.date}: a credit of ${u} does not fit an iron condor whose wider wing is ${width}`);
    return { maxGain: r2(u), maxLoss: r2(width - u), breakevens: [r2(sp - u), r2(sc + u)] };
  }
  if (row.lo == null || row.hi == null) return null;
  const width = row.hi - row.lo;
  const u = row.unit;
  if (!(u > 0 && u < width)) throw new Error(`${row.t} ${row.date}: a unit price of ${u} does not fit a ${width}-wide spread`);
  const debit = isDebit(row.kind);
  const breakeven = { "bull call": row.lo + u, "bear put": row.hi - u, "bull put": row.hi - u, "bear call": row.lo + u }[row.kind];
  return { maxGain: r2(debit ? width - u : u), maxLoss: r2(debit ? u : width - u), breakeven: r2(breakeven) };
}

/**
 * "Max gain $5.50, max loss $4.50, breakeven $64.50 at expiry.", for a condor "…, breakevens $42.90 and $62.10 at
 * expiry.", or "" when there is no spread.
 */
export function riskText(row) {
  const m = spreadMath(row);
  if (!m) return "";
  const be = m.breakevens ? `breakevens ${usd(m.breakevens[0])} and ${usd(m.breakevens[1])}` : `breakeven ${usd(m.breakeven)}`;
  return `Max gain ${usd(m.maxGain)}, max loss ${usd(m.maxLoss)}, ${be} at expiry.`;
}

/** "The book's exit: a close under $52.50." */
export const exitRuleText = (row) => `The book's exit: a close ${row.exit.op === "<" ? "under" : "above"} ${usd(row.exit.level)}.`;

/** What a roll opened, said before its price. */
// For a short, the price sentence that follows already says "Sold short".
export const rollOpenText = (row) => (!row.kind || (row.kind === "shares" && row.paid === false) ? "Opened a new position." : row.kind === "shares" ? "Bought shares." : `Opened this ${structureNoun(row)}.`);

/**
 * The result of a closing order, for one unit, in three parts so the page can set the signed figure apart:
 * `lead` before it, `result` itself, `tail` after it.
 */
export function closeParts(row) {
  const debit = rowIsDebit(row);
  const since = row.entered ? ` on ${shortDate(row.entered)}` : "";
  const basis = row.adjusted ? `a ${debit ? "cost" : "credit"} of ${usd(row.in)} after its adjustment` : `${usd(row.in)} ${debit ? "paid" : "received"}${since}`;
  // A paid-for position is usually closed by receiving, a sold one by paying. After a leg is taken off, what is
  // left can close the other way; then the two figures add up, and the sentence says so.
  const otherWay = row.received != null && row.out > 0 && row.received !== debit;
  const lead = otherWay
    ? `${row.received ? "Received" : "Paid"} ${usd(row.out)} to close ${row.rest ? "the rest" : "it"}, on top of ${basis}.`
    : `Closed ${row.rest ? "the rest " : ""}for ${usd(row.out)}, against ${basis}.`;
  // A position sold with no structure read has no known money at risk: the desk's figure is against the credit.
  const pct = row.pctOfRisk != null && (row.kind || row.paid !== false) ? `, ${Math.abs(row.pctOfRisk)}% of the money at risk` : "";
  const why = row.reason === "target" ? " The order set at entry filled." : "";
  const outside = row.carriedIn ? ` ${beforeRecord("The position")}` : "";
  return { lead, result: `${signedUsd(row.result)} a unit`, tail: `${pct}.${why}${outside}` };
}

/**
 * What a roll closed, for one unit, in the same three parts. With no entry price for the old position there is
 * no result, and `result` is empty.
 */
export function rollOutParts(row) {
  if (row.in == null) {
    const why = row.outCarriedIn ? " The earlier position was opened before the record opened, so no result is shown for it." : "";
    return { lead: `Closed the earlier position for ${usd(row.out)}.`, result: "", tail: why };
  }
  const carried = row.outCarriedIn ? ` ${beforeRecord("The earlier position")}` : "";
  // A roll row's `kind` and `paid` are the new position's, so the old one is never called a cost or a credit.
  const basis = row.adjusted ? `${usd(row.in)} after its adjustment` : `${usd(row.in)} at entry`;
  const result = `${signedUsd(row.result)} a unit`;
  // The row does not say which way the old position's close went; the figures do. Only when it went the other way
  // is the result the two amounts added together, and its sign then says whether they were paid or received.
  if (row.in > 0 && row.out > 0 && Math.abs(Math.abs(row.result) - (row.in + row.out)) < 0.005) {
    return { lead: `${row.result < 0 ? "Paid" : "Received"} ${usd(row.out)} to close the earlier position, on top of ${basis}:`, result, tail: `.${carried}` };
  }
  return { lead: `Closed the earlier position for ${usd(row.out)}, against ${basis}:`, result, tail: `.${carried}` };
}

/** The parts joined, as a reader sees them. */
export const partsText = ({ lead, result, tail }) => (result ? `${lead} ${result}${tail}` : `${lead}${tail}`);

export const CARRIED_IN_TEXT = `Opened before the record opened on ${longDate(RECORD_OPENED)}, so no result is shown for it.`;

/** A close with no entry price: the closing price where the row holds one, and why there is no result. */
export const carriedCloseText = (row) =>
  row.out != null ? `Closed for ${usd(row.out)}. The position was opened before the record opened on ${longDate(RECORD_OPENED)}, so no result is shown for it.` : CARRIED_IN_TEXT;

/** The projections the page lists, in display order. Our analysis ends at 3 months; a 6-month price in an older row is
 *  not listed (stock-analyst-platform#4727). */
export const projections = (row) =>
  [
    ["2 weeks", row.near],
    ["3 months", row.mid],
  ].filter(([, point]) => point);
