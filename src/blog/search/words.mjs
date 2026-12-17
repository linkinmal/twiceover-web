/**
 * words — the word lists the matcher reads (ADR 1197 Decisions 3 and 5). Data, shipped in the search data module, so a
 * list can change without the bundle changing. Each entry is one normalized word; the build refuses anything else.
 *
 * - `stop`: filler, dropped from a query (Growth's R2 and R12b on #4725). A query of filler alone matches nothing.
 * - `plain`: trading words that are also symbols, by hand. What ships is this list, the dictionary sweep's output
 *   (`plain-words.json`, from `scripts/gen-plain-words.mjs`) and less Growth's keep list (`keep.mjs`). In a query of two or more words they are not a stock without `$`,
 *   so "open interest" does not offer Opendoor (the PM's must-not table), nor "wheel strategy" Strategy Inc (Growth's
 *   R13: trading words that are a company's whole listed name). Trip-wire: past 100 words, ask whether a
 *   rule should replace the list.
 * - `everyday`: words that open some company's name ("Stock Yards", "Market Technology"), or are one ("Strategy").
 *   Alone, such a word is the reader's subject, not the company; its ticker still finds it.
 */
export const STOP = Object.freeze(
  "a an and are as at be best by calculate can did do does for from get go how i in is it its me my of on or should the to vs was what when where which who why with work works today tomorrow tonight latest".split(" "),
);

export const PLAIN = Object.freeze(
  "open low cash key gap cost net all iron bull bear max fly now real run safe beat pump play fund beta alpha delta gamma theta vega move pay gold rent gain bid next top grow life fast good cold live zone line band earn up out post via edit any two ten dte strategy target unusual block box pre fcf uk wti jan nov dec".split(" "),
);

export const EVERYDAY = Object.freeze(
  "at balance bell business change consumer cross extra fifty formula free group growth income investors lands long made market material moving news non once option our paid price reserve six stock strategy take third three trillion turn under unusual value where exp beta ttm gas auto house pop edge steel good luck safe job rent loan well life love post am has calc hello bid pump pct".split(" "),
);
