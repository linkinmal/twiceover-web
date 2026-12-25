/**
 * money — the one dollar formatter the blog's games and tools share (blog-handoff.md section 10, "Money and small
 * figures on a page"): thousands separators from $1,000 up. A page picks the form its figure takes and adds its own
 * sign. The typed boxes do not use it: they stay plain digits (number-input.mjs).
 */

/** Commas into the whole-number part of a plain, unsigned number: "100000.00" becomes "100,000.00". */
export function groupThousands(n) {
  const [whole, ...rest] = String(n).split(".");
  return [whole.replace(/\B(?=(\d{3})+$)/g, ","), ...rest].join(".");
}

/** A price a share, from whole cents, always two decimals: "$100,000.00". */
export const dollarsFromCents = (cents) => `$${groupThousands((cents / 100).toFixed(2))}`;

/** A whole number of dollars: a contract's amount, "$450,000". */
export const wholeDollars = (dollars) => `$${groupThousands(Math.round(dollars))}`;

/** Dollars, bare when whole and in cents otherwise: "$5,100", "$1,074.60". */
export const price = (dollars) => `$${groupThousands(Number.isInteger(dollars) ? dollars : dollars.toFixed(2))}`;
