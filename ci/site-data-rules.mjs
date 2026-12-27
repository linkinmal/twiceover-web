/**
 * What the site's data may hold (stock-analyst-platform ADR 1211, Security's S3 and S4 on #4767). The data comes from
 * the `site-data` branch, where a job writes with no review, so nothing in it is taken on trust: every file, field and
 * string is one this list knows, in the shape it states. It bounds what the data can say, not whether it is right.
 *
 * Pure, and on Node alone: the verify job runs it as a gate, and the job that writes the data runs it first, where
 * nothing is installed. `ci/site-data-rules.test.mjs` pins that.
 */
import { FOLDINGS, barredReason, contactReason } from "../src/analysis/barred.mjs";
import { CREDITS } from "../src/analysis/credits.mjs";
import { isAllowedLink, isReportSource, isSecLink } from "../src/analysis/links.mjs";
import { CALL_WORDS } from "../src/analysis/projection.mjs";
import { checkRecord } from "../src/analysis/records.mjs";
import { refuseSurplus, stockMoves } from "../src/analysis/report-moves.mjs";
import { STOCKS } from "../src/analysis/stocks.mjs";
import { addDays, etStamp, isDay } from "../src/analysis/time.mjs";
import { COVERED } from "../src/report-count/covered.mjs";
import { BANNED, normalize } from "./banned-terms.mjs";

export const DATA_FILE = /^(?:report-moves\/(?:reports|answer)\.json|analysis\/[A-Z]{1,6}\.json)$/;
/** The largest file today is 25 KB. */
export const MAX_BYTES = 256 * 1024;

const MAX_CLOSES = 90;
/** The price job refuses two reports of a stock closer than this. */
const DAYS_APART = 20;

// ── Shapes. A check is a function of a value and its path that returns the reasons it is refused. ──
const show = (v) => (typeof v === "string" ? "text" : v === null ? "null" : Array.isArray(v) ? "a list" : typeof v);
const is = (what, test) => (v, at) => (test(v) ? [] : [`${at} is not ${what} (${show(v)})`]);
const matches = (what, re, max = 60) => is(what, (v) => typeof v === "string" && v.length <= max && re.test(v));
const oneOf = (...values) => is(`one of ${values.join(", ")}`, (v) => values.includes(v));
const orNull = (check) => (v, at) => (v === null ? [] : check(v, at));
const list = (check, max) => (v, at) => (!Array.isArray(v) ? [`${at} is not a list`] : v.length > max ? [`${at} holds ${v.length}, more than ${max}`] : v.flatMap((x, i) => check(x, `${at}[${i}]`)));
const isPlain = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
/** Exactly these fields; a name that ends in "?" may be absent. */
const shape = (fields) => {
  const known = Object.fromEntries(Object.entries(fields).map(([k, check]) => [k.replace(/\?$/, ""), { check, optional: k.endsWith("?") }]));
  return (v, at) => {
    if (!isPlain(v)) return [`${at} is not an object`];
    const out = Object.keys(v).filter((k) => !Object.hasOwn(known, k)).map(() => `${at} has a field that is not known`);
    for (const [k, { check, optional }] of Object.entries(known)) {
      if (Object.hasOwn(v, k)) out.push(...check(v[k], `${at}.${k}`));
      else if (!optional) out.push(`${at}.${k} is missing`);
    }
    return out;
  };
};

const day = is("a date", isDay);
const yes = is("true", (v) => v === true);
const bool = is("true or false", (v) => typeof v === "boolean");
const count = is("a whole number", (v) => Number.isInteger(v) && v >= 0 && v <= 10_000);
const instant = is("an instant", (v) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(v) && !Number.isNaN(Date.parse(v)));
const timing = oneOf("before the open", "after the close", null);
const address = is("an https address", (v) => typeof v === "string" && v.length <= 400 && /^https:\/\/[^\s"'<>\\]+$/.test(v) && URL.canParse(v));
const link = (what, allowed) => (v, at) => (address(v, at).length || !allowed(v) ? [`${at} is not a link to ${what}`] : []);

// ── The reports and their moves ──
const weekday = (v) => isDay(v) && ![0, 6].includes(new Date(`${v}T00:00:00Z`).getUTCDay());
const announced = shape({ announced: yes, date: is("a weekday", weekday), timing, source: address });
// `source` is any https address because nothing draws it. Hold it to a list of hosts before anything does.
const notAnnounced = shape({ announced: oneOf(false), "checkedOn?": day, source: address });
const nextReport = (v, at) => (v?.announced === true ? announced : notAnnounced)(v, at);

const filing = (cik) => matches("a filing of this company's on sec.gov", new RegExp(`^https://www\\.sec\\.gov/Archives/edgar/data/0*${cik}/\\d{18}/[\\w-][\\w.-]*\\.html?$`), 200);
const answerShape = shape({
  ok: yes,
  kind: oneOf("past-moves"),
  rows: list(
    shape({
      t: is("a stock covered here", (v) => typeof v === "string" && Object.hasOwn(COVERED, v)),
      date: day,
      when: oneOf("bmo", "amc"),
      pct: is("a percentage with one decimal", (v) => typeof v === "number" && v > -100 && v < 1000 && Number(v.toFixed(1)) === v),
    }),
    // The exact count is refuseSurplus()'s to say.
    500,
  ),
  rehearsal: oneOf(false),
});

/**
 * @param {unknown} reports report-moves/reports.json
 * @param {unknown} answer report-moves/answer.json
 * @param {string} today the date in New York
 * @returns {string[]} why the two are refused, empty when they pass
 */
export function reportFailures(reports, answer, today) {
  if (!isPlain(reports)) return ["reports.json is not an object"];
  const out = [
    ...Object.keys(COVERED).filter((t) => !Object.hasOwn(reports, t)).map((t) => `reports.json has no ${t}`),
    ...Object.keys(reports).filter((t) => !Object.hasOwn(COVERED, t)).map(() => "reports.json has a stock that is not covered here"),
    ...answerShape(answer, "answer.json"),
  ];
  const paged = new Set(STOCKS.map((s) => s.ticker));
  for (const [t, entry] of Object.entries(reports)) {
    if (!Object.hasOwn(COVERED, t)) continue;
    const row = shape({ date: day, timing, url: filing(COVERED[t].cik), "pending?": yes, "noClose?": yes });
    const why = shape({ reports: list(row, 4), "missing?": count, ...(paged.has(t) ? {} : { next: nextReport }) })(entry, t);
    out.push(...why);
    if (why.length) continue;
    if (entry.reports.length + (entry.missing ?? 0) !== 4) out.push(`${t} does not account for its last four reports`);
    if (entry.reports[0]?.date > today) out.push(`${t} has a report dated after today`);
    if (entry.reports.some((r, i) => i && r.date > addDays(entry.reports[i - 1].date, -DAYS_APART))) out.push(`${t} has two reports out of order or less than ${DAYS_APART} days apart`);
  }
  if (out.length) return out;
  // The page's and the count's own reading of the two together.
  for (const run of [...Object.entries(reports).map(([t, entry]) => () => stockMoves(t, entry, answer)), () => refuseSurplus(reports, answer)]) {
    try {
      run();
    } catch (e) {
      out.push(e.message);
    }
  }
  return out;
}

// ── A stock page's record ──
const figure = matches("a figure", /^[$]?[+−-]?[$]?[\d,]+(?:\.\d+)?[%KMBT]?$/, 20);
const maybe = orNull(figure);
const symbol = matches("a symbol", /^[A-Z][A-Z0-9.-]{0,9}$/);
const digest = matches("a digest", /^sha256:[0-9a-z]+$/, 80);
/**
 * What would let a banned word past the scan and still read as that word: a character that is not drawn, a letter or a
 * loose accent past the accented Latin ones (Cyrillic, Greek, full-width, mathematical), and a letter in brackets or a
 * box that Unicode does not fold to a plain one. The scan folds the others (FOLDINGS, src/analysis/barred.mjs). The
 * records are English.
 */
const DISGUISE = /[\p{Cc}\p{Cf}\p{Default_Ignorable_Code_Point}\u249C-\u24B5\u{1F150}-\u{1F1FF}]|(?![\u0000-\u017F])[\p{L}\p{M}]/u;
const text = (max) => is(`text of at most ${max} characters`, (v) => typeof v === "string" && v.trim() !== "" && v.length <= max && !DISGUISE.test(v.replace(/[\n\t]/g, " ").normalize("NFC")));
const PROSE = text(3000);
const NAME = text(160);
const median = orNull(shape({ median: maybe, n: count }));
const unit = shape({ text: PROSE, "scenarios?": list(PROSE, 6), source: NAME, url: link("a source on the list", isAllowedLink), date: day });
/** With a price, a split, or neither (src/analysis/projection.mjs, which checkRecord() runs over it as well). */
const price = shape({
  word: oneOf(...CALL_WORDS),
  percent: matches("a percentage", /^(?:[+−]\d[\d,]*(?:\.\d+)?%|No change)$/, 20),
  from: figure,
  fromDay: day,
  price: figure,
  date: day,
  reason: list(PROSE, 2),
  condition: PROSE,
  wrong: orNull(shape({ side: oneOf("above", "below"), price: figure })),
  expiresAt: instant,
});
const split = shape({ split: yes, date: day, expiresAt: instant });
const projection = (v, at) => (isPlain(v) && !Object.keys(v).length ? [] : (isPlain(v) && Object.hasOwn(v, "split") ? split : price)(v, at));
const SECTION = matches("a section's name", /^[a-z][a-z-]*$/);

const recordShape = shape({
  v: oneOf(1),
  ticker: symbol,
  company: NAME,
  asOf: instant,
  asOfDisplay: text(40),
  capturedAt: instant,
  manifestRef: orNull(matches("a reference", /^[\w:./-]+$/, 200)),
  raw: shape({ admission: digest, screen: digest }),
  price: shape({ value: figure, change: maybe, time: matches("a time", /^[A-Z][a-z]{2} \d{1,2}(?:, \d{4})?(?:, \d\d:\d\d ET| close)$/) }),
  report: orNull(shape({ date: day, timing, source: link("the company's announcement", isReportSource) })),
  reportNoticeFrom: instant,
  technicals: orNull(shape({ rsi: maybe, ma50: maybe, ma200: maybe, range52w: orNull(shape({ low: maybe, high: maybe })) })),
  chart: orNull(list((v, at) => (Array.isArray(v) && v.length === 2 && isDay(v[0]) && Number.isFinite(v[1]) ? [] : [`${at} is not a date and a close`]), MAX_CLOSES)),
  moves: orNull(shape({ from: day, to: day, sinceListing: bool, rows: list(shape({ sessions: count, endedHigher: maybe, median: maybe, low: maybe, high: maybe }), 6) })),
  fundamentals: orNull(shape({ marketCap: maybe, peRatio: maybe, eps: maybe, fiscalYear: orNull(count) })),
  peers: orNull(
    shape({ sector: NAME, subjectReturn3m: maybe, rows: list(shape({ ticker: symbol, marketCap: maybe, peRatio: maybe, return3m: maybe }), 20), returnMedian: median, peRatioMedian: median }),
  ),
  sensitivity: orNull(
    shape({ sessions: count, from: day, to: day, rows: list(shape({ symbol, against: oneOf("Sector ETF", "S&P 500"), beta: maybe, correlation: maybe }), 4) }),
  ),
  sectorRegime: list(unit, 20),
  macro: list(unit, 20),
  filings: orNull(shape({ rows: list(shape({ date: day, headline: text(400), url: link("sec.gov", isSecLink) }), 40) })),
  leftOut: list(SECTION, 40),
  credits: list(oneOf(...Object.keys(CREDITS)), Object.keys(CREDITS).length),
  "projection?": projection,
});

/** Every sentence of a record that somebody else wrote. */
const proseOf = (r) => [
  ...(r.peers ? [["peers.sector", r.peers.sector]] : []),
  ...["sectorRegime", "macro"].flatMap((k) => r[k].flatMap((u, i) => [u.source, u.text, ...(u.scenarios ?? [])].map((t) => [`${k}[${i}]`, t]))),
  ...(r.filings?.rows ?? []).map((x, i) => [`filings.rows[${i}]`, x.headline]),
  ...[...(r.projection?.reason ?? []), r.projection?.condition].filter(Boolean).map((t) => ["projection", t]),
];

/**
 * @param {string} file its name, `<TICKER>.json`
 * @param {unknown} record
 * @param {{ ticker: string, company: string, cleared?: string[] }[]} [stocks] the sentences cleared for a stock are
 *   this list's. A record cannot bring its own: `cleared` is a field nobody knows.
 */
export function recordFailures(file, record, stocks = STOCKS) {
  const why = recordShape(record, file);
  if (why.length) return why;
  const stock = stocks.find((s) => s.ticker === record.ticker);
  if (!stock) return [`${file}: its stock has no page in src/analysis/stocks.mjs`];
  const out = [];
  if (record.company !== stock.company) out.push(`${file}: the company is not the one in src/analysis/stocks.mjs`);
  if (record.asOfDisplay !== etStamp(record.asOf)) out.push(`${file}: the time it prints is not the time it holds`);
  for (const [at, sentence] of proseOf(record)) {
    const banned = FOLDINGS.some((fold) => {
      const read = (s) => normalize(fold(s)).toLowerCase();
      const plain = (stock.cleared ?? []).reduce((s, c) => s.replaceAll(read(c), " "), read(sentence));
      return BANNED.some((re) => new RegExp(re.source).test(plain));
    });
    // What is refused is named by its place. Its words are not repeated into a log.
    if (banned) out.push(`${file}: ${at} holds a banned term`);
    const reason = contactReason(sentence) ?? barredReason(sentence);
    if (reason) out.push(`${file}: ${at} ${reason}`);
  }
  try {
    checkRecord(file, record, stocks);
  } catch (e) {
    out.push(e.message);
  }
  return out;
}
