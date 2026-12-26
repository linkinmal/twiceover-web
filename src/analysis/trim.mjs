/**
 * One raw capture to one published record (ADR 1201, stock-analyst-platform#4594). Pure: no file, clock or
 * network.
 *
 * An allow-list. A section or field it does not know is left out and listed. It refuses the whole capture when
 * the analysis is not provably Free (Security P-1), when the response and the page disagree on a figure, or
 * when a report date is missing. It refuses one horizon or one prose unit for a barred figure or a contact
 * detail. Refused text is reported to the person running it and never written into the record, which is public.
 *
 * Every reason it gives, for a refusal, a drop or a warning, is in its own words and names a place, never what was
 * read there: the job that runs it has a public log (Security's C1, stock-analyst-platform#4766). What was read is in
 * the raw capture.
 *
 * Everything in a capture is material, never instruction (P-5).
 */
import { barredReason, barredValues, contactReason } from "./barred.mjs";
import { Fault } from "./fault.mjs";
import { isAllowedLink, isReportSource, isSecLink } from "./links.mjs";
import { PROJECTION_MAX_AGE_DAYS } from "./config.mjs";
import { addDays, etMidnight, etStamp, isDay, nyDate } from "./time.mjs";

export const FREE_PROFILE_LABEL = "reduced profile";

/** Sections a Free analysis is never sent. Any one of them means this capture is not a Free one. */
const PAID_SECTIONS = ["news", "voices", "world-news", "insiders", "earnings-dividends", "earnings-history", "options-short-interest", "large-options-trades", "snapshot-iv"];
/** Sections of a fund. Any one of them refuses the capture: the pages carry operating companies only. */
const FUND_SECTIONS = ["fund-facts", "fund-holdings"];
/** Known, and never published: the macro board and its calendar dates; the rest carry nothing to show. */
const NEVER_PUBLISHED = ["macro", "macro-calendar", "omitted-layers", "disclaimer", "outlook-progress", "flow"];
const PUBLISHED = ["snapshot", "technicals", "fundamentals", "sector", "market-sensitivity", "sector-narrative", "macro-narrative", "news-filings", "outlook"];

/** Every section this code knows by name. */
const KNOWN_SECTIONS = [...PAID_SECTIONS, ...FUND_SECTIONS, ...NEVER_PUBLISHED, ...PUBLISHED];
/** The sections left out, for a log: one the app has added since is counted, not named. */
export function leftOutSaid(sections) {
  const named = sections.filter((s) => KNOWN_SECTIONS.includes(s));
  const others = sections.length - named.length;
  return [...named, ...(others ? [`${others} this code does not know`] : [])].join(", ") || "nothing";
}

/** The app's words for a frame's health (`StreamHealth` in its contracts package). */
const HEALTHS = ["missing", "conflicting", "incoherent", "withheld"];
const healthSaid = (v) => `its health is ${HEALTHS.includes(v) ? `"${v}"` : "not \"ok\""}`;

const refuse = (why) => {
  throw new Fault(why);
};

/** @returns {{ frames: Map<string, object>, profileLabels: string[], manifestRef: string|null }} the last frame of each section wins, as in the app */
export function parseStream(body) {
  const frames = new Map();
  const profileLabels = [];
  let manifestRef = null;
  let ended = false;
  const take = (f) => {
    if (!f || typeof f.section !== "string") refuse("a frame with no section name");
    frames.set(f.section, f);
  };
  for (const line of body.split("\n")) {
    if (!line.trim()) continue;
    let l;
    try {
      l = JSON.parse(line);
    } catch {
      refuse("a line of the response does not parse");
    }
    if (l.kind === "fact") take(l.frame);
    else if (l.kind === "warm" || l.kind === "ai-composite") (Array.isArray(l.frames) ? l.frames : refuse(`a ${l.kind} line with no frames`)).forEach(take);
    else if (l.kind === "error") refuse(`the stream ended in an error (${Number.isInteger(l.status) ? `status ${l.status}` : "no status"})`);
    else if (l.kind !== "done") refuse("the response has a line of a kind this code does not know");
    if (l.kind === "warm" || l.kind === "done") {
      ended = true;
      if (l.profileLabel !== undefined) profileLabels.push(l.profileLabel);
      if (typeof l.manifestRef === "string") manifestRef = l.manifestRef;
      if (l.coreDegraded) refuse("the response says its core was degraded");
    }
  }
  if (!ended) refuse("the response is incomplete (no final line)");
  return { frames, profileLabels, manifestRef };
}

/** Security P-1: Free is proved, not assumed. */
function proveFree({ frames, profileLabels }) {
  if (!profileLabels.length) refuse("not a Free analysis: it has no profile label");
  if (profileLabels.some((l) => l !== FREE_PROFILE_LABEL)) refuse(`not a Free analysis: its profile label is not "${FREE_PROFILE_LABEL}"`);
  const omitted = frames.get("omitted-layers")?.payload?.omittedLayers;
  if (!Array.isArray(omitted) || !omitted.includes("news") || !omitted.includes("voices")) refuse("not a Free analysis: it does not disclose that news and voices were left out");
  for (const s of PAID_SECTIONS) if (frames.has(s)) refuse(`not a Free analysis: it carries the paid section "${s}"`);
  for (const s of FUND_SECTIONS) if (frames.has(s)) refuse(`a fund (section "${s}"): the pages carry operating companies only`);
}

const squash = (s) => String(s ?? "").replace(/\s+/g, " ").trim();
const minus = (v) => (v.startsWith("-") ? `−${v.slice(1)}` : v);
const signed = (v) => (v === null ? null : v.startsWith("-") ? minus(v) : Number(v) > 0 ? `+${v}` : v);
const percent = (v) => (v === null || v === undefined ? null : `${signed(v)}%`);

/** 2 places, thousands separated, from a decimal string. The figure is then required on the screen. */
function money(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) refuse("the price in the response is not a number");
  return `${n < 0 ? "-" : ""}$${Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/**
 * Which of the app's marked blocks holds a section's text. The app marks a block per section, but the peers
 * table, the sensitivity table and the macro prose sit beside their block, not in it: those read the page.
 */
const BLOCKS = {
  snapshot: "snapshot",
  technicals: "technicals",
  fundamentals: "fundamentals",
  outlook: "outlook",
  "sector-narrative": "sector-narrative",
  "news-filings": "news",
};

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const empty = (v) => v === null || v === undefined || v === "";

/**
 * The second half of figure-for-figure: what the response says, the page printed. A figure is looked for
 * beside the words the app prints it under ("50-DMA 46.10", a peer's whole row), so a swapped or misread
 * field refuses the capture. A missing cell is the app's dash.
 */
function screenCheck(screen) {
  const textOf = (section) => squash(screen.sections?.[BLOCKS[section]] ?? screen.page);
  /** `what` names the figure in a refusal, in our words: the refusal does not say what it looked for. */
  const line = (section, what, ...parts) => {
    const want = parts.map((p) => (empty(p) ? "—" : squash(p)));
    if (!new RegExp(`(?<![\\w.,])${want.map(escapeRe).join(" ")}(?![\\w]|[.,]\\d)`).test(textOf(section))) {
      refuse(`the page does not print ${what} as the response has it (${section})`);
    }
  };
  /** A labelled figure: checked where there is one, passed through either way. `shown` is how the app prints it. */
  const figure = (section, what, label, value, shown = (v) => v) => {
    if (!empty(value)) line(section, what, label, shown(value));
    return value ?? null;
  };
  const says = (section, sentence) => textOf(section).toLowerCase().includes(squash(sentence).toLowerCase());
  return { line, figure, says, textOf };
}

/** The app's name for each source, and the record's (credits.mjs). */
const CREDIT_KEYS = { Tiingo: "prices", EDGAR: "filings", "World Bank": "world-bank", "AI synthesis": "ai" };
const creditsOf = (f) => [f.attribution, ...(f.additionalAttributions ?? []), ...(f.attributionNotices ?? []).map((n) => n.credit)].filter(Boolean);

function publishedCredits(used, frames) {
  const names = new Set(used.flatMap((s) => creditsOf(frames.get(s))));
  return Object.keys(CREDIT_KEYS).filter((name) => names.has(name)).map((name) => CREDIT_KEYS[name]);
}

function technicalsOf(frame, check) {
  const t = frame.payload?.technicals;
  if (!t) return null;
  const range = t.range52w ?? null;
  if (range) check.line("technicals", "the 52-week range", "52-week range", `${range.low}–${range.high}`);
  return {
    rsi: check.figure("technicals", "the RSI", "RSI", t.rsi),
    ma50: check.figure("technicals", "the 50-day average", "50-DMA", t.ma50),
    ma200: check.figure("technicals", "the 200-day average", "200-DMA", t.ma200),
    range52w: range ? { low: range.low, high: range.high } : null,
  };
}

/** Closes to the cent, at most the ninety the chart draws. */
function chartOf(frame) {
  const { closes, dates } = frame.payload ?? {};
  if (!Array.isArray(closes) || !Array.isArray(dates) || closes.length !== dates.length || closes.length > 90) return null;
  return dates.map((d, i) => (isDay(d) && Number.isFinite(Number(closes[i])) ? [d, Math.round(Number(closes[i]) * 100) / 100] : refuse("the price line does not parse")));
}

function movesOf(frame, check) {
  const m = frame.payload?.moveProfile;
  if (!m) return null;
  return {
    from: m.from,
    to: m.to,
    sinceListing: m.sinceListing === true,
    rows: m.rows.map((r, i) => {
      const row = {
        sessions: r.sessions,
        endedHigher: r.endedHigher === null ? null : `${r.endedHigher}%`,
        median: percent(r.median),
        low: r.middleHalf ? percent(r.middleHalf.low) : null,
        high: r.middleHalf ? percent(r.middleHalf.high) : null,
      };
      check.line("technicals", `row ${i + 1} of how it has moved`, `${r.sessions} sessions`, row.endedHigher, row.median, row.low === null ? null : `${row.low} to ${row.high}`);
      return row;
    }),
  };
}

/** Earnings per share as the app prints it: "$18.00", "-$0.65", up to four decimals where the figure has them. */
const perShare = (v) =>
  /^-?\d+(?:\.\d{1,8})?$/.test(v) ? `${v.startsWith("-") ? "-" : ""}$${Math.abs(Number(v)).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 4 })}` : v;

function fundamentalsOf(frame, check) {
  const f = frame.payload?.fundamentals;
  if (!f) return null;
  const year = f.epsFiscalYear ?? null;
  const labelled = (label) => (year === null ? label : `${label} (FY${year})`);
  return {
    marketCap: check.figure("fundamentals", "the market cap", "Market cap", f.marketCap),
    peRatio: check.figure("fundamentals", "the P/E", labelled("P/E"), f.peRatio),
    eps: check.figure("fundamentals", "the EPS", labelled("EPS"), f.eps, perShare),
    fiscalYear: year,
  };
}

function peersOf(frame, ticker, subjectPe, check) {
  const s = frame.payload?.sector;
  if (!s) return null;
  if (s.ticker !== ticker) refuse(`the peers section is for another stock, not ${ticker}`);
  const c = s.comparison;
  if (!c) return null;
  check.line("sector", "the sector's name", "Sector", s.sector);
  const rows = c.peers.map((p) => ({ ticker: p.ticker, marketCap: p.marketCapDisplay ?? null, peRatio: p.peRatio ?? null, return3m: percent(p.return3m) }));
  for (const [i, r] of rows.entries()) check.line("sector", `the row of peer ${i + 1}`, r.ticker, r.marketCap, r.peRatio, r.return3m);
  const subjectReturn3m = percent(c.subjectReturn3m);
  const returnMedian = c.returnMedian ? { median: percent(c.returnMedian.median), n: c.returnMedian.n } : null;
  const peRatioMedian = c.peRatioMedian ? { median: c.peRatioMedian.median, n: c.peRatioMedian.n } : null;
  if (returnMedian) check.line("sector", "the 3-month return beside the peers' median", "3-month return", subjectReturn3m, "peer median", returnMedian.median);
  if (peRatioMedian) check.line("sector", "the P/E beside the peers' median", "P/E", subjectPe, "peer median", peRatioMedian.median);
  return { sector: s.sector, subjectReturn3m, rows, returnMedian, peRatioMedian };
}

function sensitivityOf(frame, ticker, check) {
  const m = frame.payload?.marketSensitivity;
  if (!m) return null;
  if (m.subject !== ticker) refuse(`the market-sensitivity section is for another stock, not ${ticker}`);
  const against = { "sector-etf": "Sector ETF", market: "S&P 500" };
  return {
    sessions: m.sessions,
    from: m.from,
    to: m.to,
    rows: m.rows
      .filter((r) => against[r.against])
      .map((r) => {
        check.line("market-sensitivity", `the row against ${against[r.against]}`, r.ticker, against[r.against], r.beta, r.correlation);
        return { symbol: r.ticker, against: against[r.against], beta: r.beta ?? null, correlation: r.correlation ?? null };
      }),
  };
}

/** One narrative unit, or null with the reason reported. */
function unitOf(u, section, check, values, refused) {
  const texts = [u.text, ...(u.scenarios ?? [])];
  const why = texts.map((t) => contactReason(t) ?? barredReason(t, values)).find(Boolean) ?? (isAllowedLink(u.attributionUrl) ? null : "links to a host outside the allow-list");
  if (why) {
    refused.push({ section, why, text: u.text });
    return null;
  }
  if (!texts.every((t) => check.says(section, t))) refuse(`a ${section} paragraph is in the response and not in the page's text`);
  const date = nyDate(u.publishedAt);
  return { text: u.text, ...(u.scenarios ? { scenarios: [...u.scenarios] } : {}), source: u.sourceName, url: u.attributionUrl, date };
}

function filingsOf(frame, check, refused) {
  const rows = [];
  for (const r of frame.payload?.filings ?? []) {
    // A Free reader is shown one category, share issuance (8-K Item 3.02); the app omits the rest.
    if (r.category !== "offerings") continue;
    const why = contactReason(r.headline) ?? (isSecLink(r.url) ? null : "links somewhere other than sec.gov");
    if (why) refused.push({ section: "news-filings", why, text: r.headline });
    else {
      if (!check.says("news-filings", r.headline)) refuse("a filing is in the response and not in the page's text");
      rows.push({ date: nyDate(r.publishedAt), headline: r.headline, url: r.url });
    }
  }
  return { rows };
}

const HORIZONS = [
  // [horizon, label, fewest and most calendar days to its date: 10, 63 and 126 trading days]
  ["near", "NEAR · 2 WEEKS", 12, 22],
  ["mid", "MID · 3 MONTHS", 85, 100],
  ["far", "FAR · 6 MONTHS", 175, 195],
];
const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

/** The card prints "≈ JAN 19" with no year: the first such date after the analysis. */
function horizonDate(cardText, asOf) {
  const m = /≈\s*([A-Z]{3})\s+(\d{1,2})\b/i.exec(cardText);
  const month = m ? MONTHS.indexOf(m[1].toUpperCase()) : -1;
  if (month < 0) return null;
  const made = nyDate(asOf);
  for (const year of [Number(made.slice(0, 4)), Number(made.slice(0, 4)) + 1]) {
    const day = `${year}-${String(month + 1).padStart(2, "0")}-${m[2].padStart(2, "0")}`;
    if (isDay(day) && day > made) return day;
  }
  return null;
}

function horizonsOf(frame, screen, asOf, values, refused) {
  const out = [];
  for (const [horizon, label, fewest, most] of HORIZONS) {
    const read = (frame?.payload?.outlook ?? []).find((h) => h.horizon === horizon);
    if (!read?.projection) continue;
    const drop = (why) => refused.push({ section: `outlook ${horizon}`, why, text: `${read.thesis ?? ""} | ${read.note ?? ""}` });
    const shown = screen.horizons?.[horizon];
    const thesis = read.thesis ?? "";
    const condition = read.note ?? "";
    const citations = [...(read.citations ?? []), ...(read.thesisCitations ?? [])];
    if (frame.health !== "ok") drop(healthSaid(frame.health));
    else if (!thesis.trim() || !condition.trim()) drop("it has no thesis or no condition to show beside its price");
    else if (contactReason(thesis) ?? contactReason(condition)) drop(contactReason(thesis) ?? contactReason(condition));
    else if (barredReason(`${thesis} ${condition}`, values, citations)) drop(barredReason(`${thesis} ${condition}`, values, citations));
    else {
      const price = /\$[\d,]+\.\d{2}/.exec(shown?.card ?? "")?.[0];
      const date = horizonDate(shown?.card ?? "", asOf);
      const days = date ? (Date.parse(date) - Date.parse(nyDate(asOf))) / 86_400_000 : 0;
      if (!price || Math.abs(Number(price.replace(/[$,]/g, "")) - Number(read.projection.price)) > 0.005) drop("its price on the card is not the price in the response");
      else if (!date || days < fewest || days > most) drop(`its date on the card could not be read as a ${horizon} date`);
      else if (squash(shown.dialog?.thesis) !== squash(thesis) || squash(shown.dialog?.note) !== squash(condition)) drop("its thesis or condition on the page differs from the response");
      else out.push({ horizon, label, price, date, thesis, condition });
    }
  }
  return out;
}

/**
 * When each projection comes off (ADR 1201 decision 3): 00:00 ET after its own date; 00:00 ET on the report day
 * the company has next; 14 days after the analysis. An analysis made on or before the last report day may
 * predate that report, so it is off from the start.
 */
export function expiryOf({ asOf, date, cutAt, afterLastReport }) {
  if (!afterLastReport) return asOf;
  const times = [etMidnight(addDays(date, 1)), cutAt, new Date(Date.parse(asOf) + PROJECTION_MAX_AGE_DAYS * 86_400_000).toISOString()];
  return times.sort()[0];
}

/** The report facts a record is built from. Refuses a stock whose dates or sources are missing. */
export function reportOf(stock) {
  const { next, last, ticker } = stock;
  const day = next?.announced ? next?.date : next?.cutDate;
  if (!next || !isDay(day) || !isReportSource(next.source)) refuse(`${ticker}: no next report date with its source in src/analysis/stocks.mjs`);
  if (!last || !isDay(last.date) || !isReportSource(last.source)) refuse(`${ticker}: no last report date with its source in src/data/report-moves`);
  return {
    cutAt: etMidnight(day),
    lastOver: etMidnight(addDays(last.date, 1)),
    printed: next.announced ? { date: day, timing: next.timing ?? null, source: next.source } : null,
  };
}

/**
 * @param {{ body: string, screen: object, stock: object, projectionOn: boolean, hashes: {admission: string, screen: string} }} input
 * @returns {{ record: object, refused: {section: string, why: string, text: string}[], warnings: string[] }}
 */
export function trim({ body, screen, stock, projectionOn, hashes }) {
  const { ticker } = stock;
  if (screen.ticker !== ticker) refuse(`the capture is of another stock, not ${ticker}`);
  const report = reportOf(stock);
  const stream = parseStream(body);
  proveFree(stream);
  const { frames, manifestRef } = stream;
  const check = screenCheck(screen);
  const refused = [];
  const warnings = [];

  const leftOut = [...frames.keys()].filter((s) => !PUBLISHED.includes(s)).sort();
  const usable = new Map();
  for (const s of PUBLISHED) {
    const f = frames.get(s);
    if (!f) continue;
    const unknown = creditsOf(f).find((c) => !Object.hasOwn(CREDIT_KEYS, c));
    if (unknown || f.health !== "ok") {
      leftOut.push(s);
      warnings.push(`${s} left out: ${unknown ? "it carries a credit that is not cleared" : healthSaid(f.health)}`);
    } else usable.set(s, f);
  }

  const snapshot = usable.get("snapshot") ?? refuse("no price in the response");
  const technicals = usable.get("technicals") ?? refuse("no technicals in the response: there is no evidence to show");
  const value = money(snapshot.payload.price);
  check.line("snapshot", "the price", value);
  // The session change is the app's own arithmetic: read it as printed rather than work it out again.
  const change = new RegExp(`${escapeRe(value)} · ([+\\-−]\\d+(?:\\.\\d+)?%)`).exec(check.textOf("snapshot"))?.[1] ?? null;
  const time = /(?:[A-Z][a-z]{2} \d{1,2}(?:, \d{4})?)(?:, \d\d:\d\d ET| close)/.exec(check.textOf("snapshot"))?.[0] ?? refuse("the page shows no time for the price");
  const price = { value, change, time };

  const outlook = usable.get("outlook");
  const asOf = new Date(outlook?.asOf ?? snapshot.asOf).toISOString();
  if (outlook && !check.says("outlook", etStamp(asOf))) refuse(`the page does not show the analysis's own time, ${etStamp(asOf)}`);
  const afterLastReport = asOf >= report.lastOver;
  if (asOf >= report.cutAt) {
    // A printed date this analysis does not precede would have the page call a report that is out still to come.
    if (report.printed) refuse(`the next report date in src/analysis/stocks.mjs, ${report.printed.date}, had come when this analysis was made: run the trim again once ${ticker}'s report is in src/data/report-moves`);
    warnings.push(`${ticker} may have reported since its newest report in src/data/report-moves: no projection will show until that one is in`);
  }
  if (!afterLastReport) warnings.push("this analysis was made on or before the last report day: no projection will show");

  const macroRows = frames.get("macro")?.payload?.rows ?? [];
  const values = barredValues(macroRows);
  const narrative = (section) => (usable.get(section)?.payload?.units ?? []).map((u) => unitOf(u, section, check, values, refused)).filter(Boolean);

  const fundamentals = usable.has("fundamentals") ? fundamentalsOf(usable.get("fundamentals"), check) : null;

  const record = {
    v: 1,
    ticker,
    company: stock.company,
    asOf,
    asOfDisplay: etStamp(asOf),
    capturedAt: screen.capturedAt,
    manifestRef,
    raw: hashes,
    price,
    report: report.printed,
    reportNoticeFrom: afterLastReport ? report.cutAt : asOf,
    technicals: technicalsOf(technicals, check),
    chart: chartOf(technicals),
    moves: movesOf(technicals, check),
    fundamentals,
    peers: usable.has("sector") ? peersOf(usable.get("sector"), ticker, fundamentals?.peRatio ?? null, check) : null,
    sensitivity: usable.has("market-sensitivity") ? sensitivityOf(usable.get("market-sensitivity"), ticker, check) : null,
    sectorRegime: narrative("sector-narrative"),
    macro: narrative("macro-narrative"),
    filings: usable.has("news-filings") ? filingsOf(usable.get("news-filings"), check, refused) : null,
    leftOut: [...new Set(leftOut)].sort(),
  };
  if (!record.chart) warnings.push("no price line: the response's closes are missing or not the shape expected");

  if (projectionOn) {
    const horizons = horizonsOf(outlook, screen, asOf, values, refused);
    record.projection = { horizons: horizons.map((h) => ({ ...h, expiresAt: expiryOf({ asOf, date: h.date, cutAt: report.cutAt, afterLastReport }) })) };
  }

  const used = [...usable.keys()].filter((s) => s !== "outlook" || (record.projection?.horizons.length ?? 0) > 0);
  record.credits = publishedCredits(used, frames);

  return { record, refused, warnings };
}
