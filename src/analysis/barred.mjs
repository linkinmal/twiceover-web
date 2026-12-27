/**
 * What captured prose may not say on a public page (Security on stock-analyst-platform#4594, 22 December).
 * Prose is never edited: a sentence that fails takes the whole projection, or its whole unit, off the page.
 * A false refusal costs one block and is printed for a person to read.
 */

/** Names whose VALUES may not appear (naming them without a number is fine), and what a refusal calls each. */
const BARRED_NAMES = [
  [/\bvix\w*/i, "the VIX"],
  [/volatility index/i, "a volatility index"],
  [/\bs\s*&\s*p(?:\s*500)?\b|\bs&p500\b|\bspx\b|\bstandard (?:&|and) poor/i, "the S&P 500"],
  [/\boecd\b/i, "the OECD"],
  [/leading indicator/i, "a leading indicator"],
  [/\bgdpnow\b/i, "GDPNow"],
  [/breakeven (?:inflation|rate)|inflation breakeven/i, "breakeven inflation"],
  [/(?:credit|high[- ]yield|junk(?: bond)?|corporate|option[- ]adjusted|treasury|10-year[- ]2-year) spreads?/i, "a spread"],
  [/\bHY OAS\b/i, "a spread"],
  [/\bVXV\b/i, "the VXV"],
  [/\bfear (?:gauge|index)\b/i, "a fear gauge"],
  [/financial stress/i, "financial stress"],
  [/\bsahm\b/i, "the Sahm rule"],
  [/recession probability/i, "a recession probability"],
  [/expected inflation/i, "expected inflation"],
];

/** Numbers that are part of a name or a span of time, not a reading. The index is also written "S&P® 500". */
const NOT_A_VALUE = /\bs\s*&\s*p\s*[®™℠]?\s*500\b|\bvix3m\b|\b\d+[- ](?:day|week|month|year|quarter|session|trading[- ]day)s?\b|\b(?:19|20)\d\d\b|\bq[1-4]\b|\b[1-4]q\b/gi;

/** Macro board rows whose values no prose may repeat. */
export const BARRED_ROWS = Object.freeze([
  "vix",
  "vix-3m",
  "sp500",
  "leading-indicator",
  "financial-stress",
  "breakeven-5y",
  "breakeven-10y",
  "expected-inflation-1y",
  "spread-10y-2y",
  "spread-10y-3m",
  "recession-probability",
  "sahm-rule",
  "gdpnow",
  // Kept off the app's board today (board-view.ts); listed so a later app cannot send one past this.
  "high-yield-spread",
  "growth-nowcast",
]);

/** Citation roles (the app's `FigureRole`s) that mark a quoted figure as one of those readings. */
const BARRED_ROLE = /^(?:vix|vxvcls|sp500|t10y2y|t10y3m|t5yie|t10yie|oecd|credit|gdpnow|growth-nowcast|high-yield|breakeven|spread-10y|expected-inflation|sahm-rule|recession-probability|financial-stress|leading-indicator)/;

export const sentences = (text) => text.split(/(?<=[.!?;])\s+/).filter(Boolean);

/**
 * The ways a barred reading might be written in a sentence. Only forms distinct enough to mean that reading
 * (a decimal, or four or more digits): "20" alone would match half of any thesis.
 *
 * @param {{ key: string }[]} rows the macro board rows of the capture
 * @returns {{ form: string, row: string }[]} each form, with the name in BARRED_ROWS it is a reading of
 */
export function barredValues(rows) {
  const out = new Map();
  const add = (s, row) => {
    const n = Number(s);
    if (!Number.isFinite(n)) return;
    const forms = [s, n.toFixed(1), n.toFixed(2)];
    if (Math.abs(n) >= 1000) {
      const whole = Math.round(n);
      forms.push(String(whole), whole.toLocaleString("en-US"), n.toLocaleString("en-US", { maximumFractionDigits: 2 }));
    }
    for (const f of forms) if (f.includes(".") || f.replace(/\D/g, "").length >= 4) out.set(f, row);
  };
  const walk = (v, key, row) => {
    if (Array.isArray(v)) v.forEach((x) => walk(x, key, row));
    else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) walk(x, k, row);
    else if (typeof v === "string" && key === "value") add(v, row);
  };
  for (const row of rows) if (BARRED_ROWS.includes(row?.key)) walk(row, "", row.key);
  return [...out].map(([form, row]) => ({ form, row }));
}

const asWritten = (s) => s;
/** Symbols folded to the letters they show: a circled B, "㎜", and "™" as "TM". */
const folded = (s) => s.normalize("NFKC");
/**
 * The same, with "™" and "℠" left as signs. As letters they join the word beside them: "S&P 500™" became "S&P 500TM",
 * a name turned into a figure, and a circled "BUY™" became "BUYTM", which no rule knows. They are not dropped, because
 * that joins what stands on either side of them.
 */
const foldedButMarks = (s) => s.replace(/[^™℠]+/g, folded);

/** Every way a text is read. What any one of them finds counts. */
export const FOLDINGS = Object.freeze([asWritten, folded, foldedButMarks]);
/** The ways a value beside a name is read. No name in BARRED_NAMES holds TM or SM, so none can be spelled with a mark. */
const VALUE_FOLDINGS = [asWritten, foldedButMarks];
/** The first thing `read` finds in any of the readings, or null. */
const inAny = (foldings, text, read) => foldings.reduce((found, fold) => found ?? read(fold(text)), null);

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** A whole figure in a text: not the inside of a longer number. */
export const figureRe = (figure) => new RegExp(`(?<![\\d]|\\d[.,])${escape(figure)}(?!\\d|[.,]\\d)`, "i");

/**
 * @param {string} text
 * @param {{ form: string, row: string }[]} [values] barredValues() of the capture
 * @param {{ role?: string }[]} [citations]
 * @returns {string|null} why this prose may not be published, or null. In this file's own words, never the prose's or
 *   the figure's: the reason goes into a public log.
 */
export function barredReason(text, values = [], citations = []) {
  const role = citations.map((c) => BARRED_ROLE.exec(c?.role ?? "")?.[0]).find(Boolean);
  if (role) return `cites a barred reading (${role})`;
  return inAny(VALUE_FOLDINGS, text, (shown) => {
    for (const s of sentences(shown)) {
      const name = BARRED_NAMES.find(([re]) => re.test(s));
      if (name && /\d/.test(s.replace(NOT_A_VALUE, " "))) return `states a value beside ${name[1]}`;
    }
    const value = values.find((v) => figureRe(v.form).test(shown));
    return value ? `repeats a barred reading (${value.row})` : null;
  });
}

const CONTACT = [
  [/\bhttps?:\/\/|\bwww\./i, "a web address"],
  [/[\w.+-]+@[\w-]+\.[a-z]{2,}/i, "an email address"],
  [/\b[a-z0-9-]+\.(?:com|org|net|io|gov|edu|info|biz|ai|app|co|xyz|me|ly|gg)\b(?![.-]?\w)/i, "a web address"],
  [/(?<!\d)(?:\+\d[\d\s().-]{7,}\d|\(?\d{3}\)?[\s.-]\d{3}[\s.-]\d{4})(?!\d)/, "a phone number"],
];

/** Security P-3: no web address, email or phone number inside prose. */
export function contactReason(text) {
  return inAny(FOLDINGS, text, (shown) => {
    const hit = CONTACT.find(([re]) => re.test(shown));
    return hit ? `carries ${hit[1]}` : null;
  });
}
