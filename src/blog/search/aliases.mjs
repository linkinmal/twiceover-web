/**
 * aliases — names traders type for a stock whose listed name differs (Growth's R6 on #4725, as the Engineer checked it
 * against the symbol index on 16 Dec). An alias wins over the symbol and name rules: "coke" is KO, though COKE is a
 * symbol; "$coke" is still COKE. Each target must be a row of src/data/symbol-index.json; the build refuses one that
 * is not. Trip-wire: near 60, ask whether a rule should replace the list.
 *
 * Left out, and why: names the listed name already gives (googl, coca-cola, mcdonalds, jnj, at&t, jpm, wells fargo,
 * eli lilly, super micro, procter); berkshire, which has no symbol
 * of the form the site accepts.
 */
export const ALIASES = Object.freeze([
  ["google", "GOOGL"],
  ["russell 2000", "IWM"],
  ["rut", "IWM"],
  ["robinhood", "HOOD"],
  ["citi", "C"],
  ["facebook", "META"],
  ["fb", "META"],
  ["disney", "DIS"],
  ["coke", "KO"],
  ["j&j", "JNJ"],
  ["johnson and johnson", "JNJ"],
  ["att", "T"],
  ["jp morgan", "JPM"],
  ["chase", "JPM"],
  ["bofa", "BAC"],
  ["goldman", "GS"],
  ["amex", "AXP"],
  ["lilly", "LLY"],
  ["tsmc", "TSM"],
  ["taiwan semi", "TSM"],
  ["supermicro", "SMCI"],
  ["p&g", "PG"],
  ["exxon", "XOM"],
  ["s&p", "SPY"],
  ["s&p 500", "SPY"],
  ["sp500", "SPY"],
  ["spx", "SPY"],
]);
