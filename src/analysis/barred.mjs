/**
 * What captured prose may not say on a public page (Security on stock-analyst-platform#4594, 22 December).
 * Prose is never edited: a sentence that fails takes its whole horizon, or its whole unit, off the page.
 * A false refusal costs one block and is printed for a person to read.
 */

/** Names whose VALUES may not appear (naming them without a number is fine). */
const BARRED_NAMES = [
  /\bvix\w*/i,
  /volatility index/i,
  /\bs\s*&\s*p(?:\s*500)?\b|\bs&p500\b|\bspx\b|\bstandard (?:&|and) poor/i,
  /\boecd\b/i,
  /leading indicator/i,
  /\bgdpnow\b/i,
  /breakeven (?:inflation|rate)|inflation breakeven/i,
  /(?:credit|high[- ]yield|junk(?: bond)?|corporate|option[- ]adjusted|treasury|10-year[- ]2-year) spreads?/i,
  /\bHY OAS\b/i,
  /\bVXV\b/i,
  /\bfear (?:gauge|index)\b/i,
  /financial stress/i,
  /\bsahm\b/i,
  /recession probability/i,
  /expected inflation/i,
];

/** Numbers that are part of a name or a span of time, not a reading. */
const NOT_A_VALUE = /\bs\s*&\s*p\s*500\b|\bs&p500\b|\bvix3m\b|\b\d+[- ](?:day|week|month|year|quarter|session|trading[- ]day)s?\b|\b(?:19|20)\d\d\b|\bq[1-4]\b|\b[1-4]q\b/gi;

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
 */
export function barredValues(rows) {
  const out = new Set();
  const add = (s) => {
    const n = Number(s);
    if (!Number.isFinite(n)) return;
    const forms = [s, n.toFixed(1), n.toFixed(2)];
    if (Math.abs(n) >= 1000) {
      const whole = Math.round(n);
      forms.push(String(whole), whole.toLocaleString("en-US"), n.toLocaleString("en-US", { maximumFractionDigits: 2 }));
    }
    for (const f of forms) if (f.includes(".") || f.replace(/\D/g, "").length >= 4) out.add(f);
  };
  const walk = (v, key) => {
    if (Array.isArray(v)) v.forEach((x) => walk(x, key));
    else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) walk(x, k);
    else if (typeof v === "string" && key === "value") add(v);
  };
  for (const row of rows) if (BARRED_ROWS.includes(row?.key)) walk(row, "");
  return [...out];
}

/** A text is read as it stands, and with its symbols folded to the letters they show (a circled B, "㎜"). */
export const FOLDINGS = Object.freeze([(s) => s, (s) => s.normalize("NFKC")]);
/** The first thing `read` finds in either reading, or null. */
const inEither = (text, read) => FOLDINGS.reduce((found, fold) => found ?? read(fold(text)), null);

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** A whole figure in a text: not the inside of a longer number. */
export const figureRe = (figure) => new RegExp(`(?<![\\d]|\\d[.,])${escape(figure)}(?!\\d|[.,]\\d)`, "i");

/** @returns {string|null} why this prose may not be published, or null */
export function barredReason(text, values = [], citations = []) {
  const role = citations.find((c) => BARRED_ROLE.test(c?.role ?? ""));
  if (role) return `cites a barred reading (${role.role})`;
  return inEither(text, (shown) => {
    for (const s of sentences(shown)) {
      const name = BARRED_NAMES.find((re) => re.test(s));
      if (name && /\d/.test(s.replace(NOT_A_VALUE, " "))) return `states a value beside "${name.exec(s)[0]}"`;
    }
    const value = values.find((v) => figureRe(v).test(shown));
    return value ? `repeats a barred reading (${value})` : null;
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
  return inEither(text, (shown) => {
    const hit = CONTACT.find(([re]) => re.test(shown));
    return hit ? `carries ${hit[1]}` : null;
  });
}
