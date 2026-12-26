/**
 * What may be said about a capture that went wrong. The job's log and the spend ledger are public, and no captured text
 * may reach either (Security's C1, stock-analyst-platform#4766).
 *
 * An error is repeated only if it is a Fault: its message is this code's own words, never a word of what was read. Any
 * other error may quote it (JSON.parse prints the text it failed on, the browser prints the page's own errors), so it is
 * named by its kind, its code and where it happened.
 */
export class Fault extends Error {
  /**
   * @param {string} message our own words
   * @param {string} [detail] what was read, for the raw capture's folder alone
   */
  constructor(message, detail) {
    super(message);
    this.detail = detail;
  }
}

/** The error in words that may be printed or written to the ledger. */
export function saidOf(e) {
  if (e instanceof Fault) return e.message;
  const kind = /^[A-Za-z]{1,40}$/.test(e?.name ?? "") ? e.name : "an error";
  const code = /^[A-Z][A-Z0-9_]{1,40}$/.test(e?.code ?? "") ? ` ${e.code}` : "";
  // A stack begins with the message, so that is taken out before a place is looked for.
  const at = /^\s+at .*?([\w.-]+\.mjs:\d+):\d+\)?$/m.exec(String(e?.stack ?? "").replace(String(e?.message), ""))?.[1];
  return `${kind}${code}${at ? ` at ${at}` : ""}`;
}

/** What was read, or the whole of an error that is not ours: for the raw capture's folder alone. */
export const detailOf = (e) => (e instanceof Fault ? (e.detail ?? null) : String(e?.stack ?? e));
