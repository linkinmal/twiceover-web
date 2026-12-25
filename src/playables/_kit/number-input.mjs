/**
 * number-input — read a typed number the way the tool pages accept it (blog-handoff.md section 5): digits with an
 * optional decimal mark, a dot or a comma, or a number written with thousands separators as a US reader writes it.
 * Anything else (a sign, an exponent, a space inside, text) is not a number. Returns NaN for those, so the caller's
 * range check marks the box invalid.
 *
 * What a comma means (stock-analyst-platform#4368, which replaces the refusal of #4366):
 *   - groups of three behind one to three digits, the first not a zero, are thousands: "1,250" is 1250, "1,250.50" is
 *     1250.5, "12,345,678" is 12345678. A price is never typed to three decimals, so "1,250" is not taken for 1.25,
 *     and the page prints back what it read ("$1,250.00") beside the box;
 *   - one comma with any other number of digits behind it is the decimal mark: "104,5" is 104.5, "2,46" is 2.46;
 *   - a comma and three digits that is not such a number ("0,125", "1250,500") could be either, and is refused.
 */
const PLAIN = /^(\d+\.?\d*|\.\d+)$/;
const GROUPED = /^[1-9]\d{0,2}(,\d{3})+(\.\d*)?$/;
const EITHER = /,\d{3}$/;

/** @param {string} text what the reader typed */
export function readNumber(text) {
  const t = String(text).trim();
  if (GROUPED.test(t)) return parseFloat(t.replaceAll(",", ""));
  if (EITHER.test(t)) return NaN;
  const s = t.replace(",", ".");
  return PLAIN.test(s) ? parseFloat(s) : NaN;
}

/** The text a box shows for a number: whole numbers bare, else two decimals. */
export function showNumber(x) {
  return Number.isInteger(x) ? String(x) : x.toFixed(2);
}

export const BAD_NUMBER = "One of these numbers is out of range. The page still shows the last numbers that worked.";

const esc = (x) => String(x).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** One labelled box. The unit sits at the box, so a reader does not type 246 for $2.46. The value is escaped. */
export function rowHtml(id, label, value, u) {
  return `<div class="trow"><label for="${id}">${label}${u ? ` <span class="u">${u}</span>` : ""}</label><input id="${id}" type="text" inputmode="decimal" autocomplete="off" value="${esc(value)}" aria-describedby="${id}-x"><small id="${id}-x" hidden></small></div>`;
}
