/**
 * A new report into the two files of src/data/report-moves/ (stock-analyst-platform#4766): its row and its move in,
 * the oldest of the four out. Pure. Everything else in the files comes out as it went in, `next` included.
 */
import { AFTER, BEFORE } from "./filings.mjs";

export const WHEN = Object.freeze({ [BEFORE]: "bmo", [AFTER]: "amc" });

/** The move a price answer gives for one report, or null: an answer for anything else is no answer. */
export function moveIn(answer, { t, date, timing }) {
  if (answer?.ok !== true || answer.kind !== "past-moves" || answer.rehearsal !== false || answer.rows?.length !== 1) return null;
  const [r] = answer.rows;
  return r.t === t && r.date === date && r.when === WHEN[timing] && Number.isFinite(r.pct) ? r.pct : null;
}

/**
 * @param {{ reports: object, answer: object }} data the two files
 * @param {{ t: string, date: string, timing: string, url: string }[]} rows
 * @param {object[]} answers the price job's, one report each
 * @returns {{ reports: object, answer: object, added: object[], unanswered: object[] }}
 */
export function addReports({ reports, answer }, rows, answers) {
  const out = { reports: structuredClone(reports), answer: structuredClone(answer), added: [], unanswered: [] };
  for (const row of rows) {
    const { t, date, timing, url } = row;
    const pct = answers.map((a) => moveIn(a, row)).find((m) => m !== null);
    const entry = out.reports[t];
    if (pct === undefined || !entry) {
      out.unanswered.push({ t, date });
      continue;
    }
    const held = entry.reports.filter((r) => !(r.date === date && r.pending));
    entry.reports = [{ date, timing, url }, ...held].slice(0, 4);
    const kept = new Set(entry.reports.map((r) => r.date));
    const mine = out.answer.rows.filter((a) => a.t === t && kept.has(a.date));
    const at = out.answer.rows.findIndex((a) => a.t === t);
    const others = out.answer.rows.filter((a) => a.t !== t);
    const before = at < 0 ? others.length : out.answer.rows.slice(0, at).filter((a) => a.t !== t).length;
    out.answer.rows = [...others.slice(0, before), { t, date, when: WHEN[timing], pct }, ...mine, ...others.slice(before)];
    out.added.push({ t, date });
  }
  return out;
}

const inline = (o) => `{ ${Object.entries(o).map(([k, v]) => `${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(", ")} }`;

/** reports.json as it is written: a report a line, so that a change reads as one. */
export function formatReports(reports) {
  const stocks = Object.entries(reports).map(([t, entry]) => {
    const fields = Object.entries(entry).map(([k, v]) =>
      Array.isArray(v) ? `    ${JSON.stringify(k)}: [\n${v.map((r) => `      ${inline(r)}`).join(",\n")}\n    ]` : `    ${JSON.stringify(k)}: ${v && typeof v === "object" ? inline(v) : JSON.stringify(v)}`,
    );
    return `  ${JSON.stringify(t)}: {\n${fields.join(",\n")}\n  }`;
  });
  return `{\n${stocks.join(",\n")}\n}\n`;
}

export const formatAnswer = (answer) => `${JSON.stringify(answer, null, 1)}\n`;
