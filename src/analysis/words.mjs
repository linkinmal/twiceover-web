// Every string on the public stock pages (stock-analyst-platform#4594). Pure: no clock, no file.
// The Engineer ports these as they are. Figures come from the record; no word here states one.
//
// Rules the strings keep: past tense for anything the capture saw, because the page is read days later;
// never "target", "forecast", "prediction", "will" or "accurate". No verdict word outside the projection panel; inside
// it stands the app's own word and nothing else (ADR 1201 Amendment 3). Dates are month first, as in that panel's
// captured words and on the rest of the site.

export const num = (s) => (s === null || s === undefined ? null : Number(String(s).replace(/[$,%+]/g, "").replace("−", "-")));

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const dayShort = (iso) => { const [, m, d] = iso.slice(0, 10).split("-").map(Number); return `${MONTHS[m - 1]} ${d}`; };
export const dayLong = (iso) => `${dayShort(iso)}, ${iso.slice(0, 4)}`;
/** The New York date of an instant. `asOf` is UTC: an evening capture is already tomorrow there. */
export const etDay = (instant) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(instant));
export const monthYear = (iso) => `${MONTHS[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`;

// ── The card ────────────────────────────────────────────────────────────────
export const heading = (r) => `${r.company} (${r.ticker})`;
export const stamp = (r) => `Analysis as of ${r.asOfDisplay}`;
/** The age, after the stamp. Nothing on the day itself; the Worker fills the number from day 2. */
export const AGE_ONE = " · 1 day old";
export const AGE_MANY = [" · ", " days old"];

const side = (price, avg) => (price > avg ? "above" : price < avg ? "below" : "level with");
const averagesOf = (r) =>
  [[r.technicals?.ma50, "50-day"], [r.technicals?.ma200, "200-day"]]
    .filter(([v]) => num(v) !== null)
    .map(([v, name]) => ({ name, value: v, side: side(num(r.price.value), num(v)) }));

/** The one line over the chart. */
export function headline(r) {
  const a = averagesOf(r);
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  if (a.length === 2 && a[0].side === a[1].side) return `${cap(a[0].side)} its 50-day and 200-day averages`;
  if (a.length === 2) return `${cap(a[1].side)} its 200-day average, ${a[0].side} its 50-day`;
  if (a.length === 1) return `${cap(a[0].side)} its ${a[0].name} average`;
  return "Price over the last 90 sessions";
}

export const chartAlt = (r) =>
  `Daily closes from ${dayLong(r.chart[0][0])} to ${dayLong(r.chart.at(-1)[0])}, with the 50-day and 200-day averages${r.report ? ` and the report date, ${dayLong(r.report.date)}` : ""}.`;

/** The price's own time. The stamp above it already has the date, so a same-day quote shows the time alone. */
export function priceTime(r) {
  const m = /^([A-Z][a-z]{2}) (\d{1,2}), (\d\d:\d\d ET)$/.exec(r.price.time);
  return m && `${m[1]} ${Number(m[2])}` === dayShort(etDay(r.asOf)) ? `at ${m[3]}` : r.price.time;
}

export const RANGE_LABEL = "52-week";

/** The line links to the company's announcement, and the credits at the foot name it. */
export const nextReport = (r) => `Next report: ${dayShort(r.report.date)}${r.report.timing ? `, ${r.report.timing}` : ""} ↗`;
export const REPORT_CREDIT = "Report date: company announcement";

/** Under the stamp, above the price, from the report cut. An unannounced date is never printed or implied. */
export const fromBefore = (r) =>
  r.report
    ? `These figures are from before ${r.company}’s ${dayShort(r.report.date)} report.`
    : `${r.company}’s next report is close or already out.`;

/** The link down to the panel, only while the panel holds a price. It carries neither the price nor the word. */
export const JUMP = "Our projection for 3 months";

// ── The fixed summary ───────────────────────────────────────────────────────
export const SUMMARY_HEADING = "What the figures showed";

export function summarySentences(r) {
  const out = [];
  const a = averagesOf(r);
  const price = r.price.value;
  if (a.length === 2 && a[0].side === a[1].side)
    out.push(`The price was ${price}, ${a[0].side} its 50-day average ($${a[0].value}) and its 200-day average ($${a[1].value}).`);
  else if (a.length === 2)
    out.push(`The price was ${price}, ${a[1].side} its 200-day average ($${a[1].value}) and ${a[0].side} its 50-day average ($${a[0].value}).`);
  else if (a.length === 1) out.push(`The price was ${price}, ${a[0].side} its ${a[0].name} average ($${a[0].value}).`);

  const low = r.technicals?.range52w?.low, high = r.technicals?.range52w?.high;
  if (num(low) !== null && num(high) !== null && num(high) > num(low)) {
    // The range is built from daily bars, so a live price can sit outside it.
    const at = (num(price) - num(low)) / (num(high) - num(low));
    const where = at > 1 ? "above" : at < 0 ? "below" : `in the ${at >= 2 / 3 ? "top" : at <= 1 / 3 ? "bottom" : "middle"} third of`;
    out.push(`${a.length ? "That was" : `The price was ${price},`} ${where} its 52-week range, $${low} to $${high}.`);
  }
  if (r.technicals?.rsi) out.push(`Its 14-day RSI was ${r.technicals.rsi}.`);

  const ret = r.peers?.subjectReturn3m, retMedian = r.peers?.returnMedian?.median;
  if (ret && retMedian) out.push(`Its 3-month return was ${ret}, against a peer median of ${retMedian}.`);

  const pe = r.fundamentals?.peRatio, peMedian = r.peers?.peRatioMedian?.median;
  if (pe && peMedian) out.push(`Its P/E was ${pe}, against a peer median of ${peMedian}.`);
  return out;
}

// ── Evidence ────────────────────────────────────────────────────────────────
export const PEERS_HEADING = "Against its peers";
export function peersHeadline(r) {
  const s = num(r.peers.subjectReturn3m), m = num(r.peers.returnMedian?.median);
  if (s === null || m === null) return "Its 3-month return and P/E beside its peers";
  return s > m ? "Ahead of the peer median over 3 months" : s < m ? "Behind the peer median over 3 months" : "Level with the peer median over 3 months";
}
export const peersNote = (r) =>
  `Sector: ${r.peers.sector}. Medians over ${r.peers.returnMedian?.n ?? r.peers.rows.length} peers (P/E over ${r.peers.peRatioMedian?.n ?? 0}). P/E is trailing, from each company’s latest annual filing, so fiscal years vary.`;
export const PEER_MEDIAN = "Peer median";

// ── After its earnings reports (report-moves.mjs in the design folder). No average, no verdict, no price. ──
export const REPORTS = {
  heading: "After its earnings reports",
  what: "From the closing price before each report to the next closing price.",
  notShown: "move not shown",
  notIn: "move not in yet",
  /** A company name that ends in a period ("Netflix, Inc.") closes the sentence itself. */
  none: (company) => `No earnings reports on record for ${company.replace(/\.$/, "")}.`,
  noMoves: (company) => `We can’t show how the price moved after ${company}’s reports.`,
  onRecord: (n) => `${n} ${n === 1 ? "report" : "reports"} on record.`,
  missing: (n) => (n === 1 ? "One report is missing from this list." : `${n} reports are missing from this list.`),
  /** Past the report cut, while that report is not a row. An unannounced date is never printed. */
  afterCut: (r) => (r.report ? `The ${dayShort(r.report.date)} report is not in this list.` : "A newer report may not be in this list."),
  source: "Report dates from company filings · ",
};
export const signedPct = (move) => (move > 0 ? `+${move.toFixed(1)}%` : move < 0 ? `−${Math.abs(move).toFixed(1)}%` : "0.0%");

export const MOVES_HEADING = "How this stock has moved";
export const movesNote = (r, projectionOn) =>
  `Every 2-week, 3-month and 6-month stretch from ${monthYear(r.moves.from)} to ${monthYear(r.moves.to)}${r.moves.sinceListing ? ", its whole listed history" : ""}. The dotted line is no change.${projectionOn ? " This is the past, not our projection." : ""}`;
export const span = (sessions) => ({ 10: "2 weeks", 63: "3 months", 126: "6 months" })[sessions] ?? `${sessions} sessions`;
/** The two ends of a bar are said in words: beside the bar they read as the worst and best moves. */
export const movesRange = (row) => `Half of the ${span(row.sessions).replace(" ", "-").replace(/s$/, "")} stretches ended between ${row.low} and ${row.high}`;
export const movesLine = (row) => [row.median && `Median ${row.median}`, row.endedHigher && `ended higher ${row.endedHigher} of the time`].filter(Boolean).join(" · ");

export const SENSITIVITY_HEADING = "How it moves with its sector and the market";
export const sensitivityLine = (row) => [row.symbol ? `${row.against} (${row.symbol})` : row.against, row.beta ?? "—", row.correlation ?? "—"];

export const FUNDAMENTALS_HEADING = "Fundamentals";
export const fundamentalLabels = (f) => ["Market cap", `P/E${f.fiscalYear ? ` (FY${f.fiscalYear})` : ""}`, `EPS${f.fiscalYear ? ` (FY${f.fiscalYear})` : ""}`];

/** Cents always, up to four decimals where the figure has them, as the app prints it. A loss reads sign first. */
export const perShare = (v) => `${/^[-−]/.test(v) ? "−" : ""}$${Math.abs(num(v)).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`;

export const SECTOR_HEADING ="Sector regime";
export const MACRO_HEADING = "Macro & regime";
export const more = (n) => `${n} more`;

export const FILINGS_HEADING = "SEC filings";
/** Says why this is the only kind listed. */
export const filingsKind = (r) => `Share issuance, 30 days to ${dayShort(etDay(r.asOf))}`;
export const noFilings = (r) => `No share-issuance filings in the 30 days to ${dayShort(etDay(r.asOf))}.`;

// ── Our projection ──────────────────────────────────────────────────────────
// One projection, about three months out, from the app's own `page` block. The word, the prices, the percentage, the
// reason and the condition are the app's, character for character. Nothing here works one out.
/** Over a price. Our name stands above the word and the price, so a picture of either still says whose they are (ADR 0231). */
export const PROJECTION_HEADING = "Our projection for 3 months";
/** Over a panel with no price. */
export const PROJECTION_HEADING_NONE = "Our projection";
/** Under the heading, above the word: which stock, and when. The word never stands without it. */
export const madeAt = (r) => `${r.ticker} · ${r.asOfDisplay}`;
/**
 * "$466.63 on Dec 24", then "by Mar 30". The first date is the day of that price, not of the analysis: one made on a
 * Saturday starts from Thursday's close.
 */
export const fromPrice = (p) => `${p.from} on ${dayShort(p.fromDay)}`;
export const byDate = (p) => `by ${dayShort(p.date)}`;
/** A Free analysis weighs none of the three, and a reader here before earnings would assume the last. */
export const MADE_WITHOUT = "Made by our AI without news headlines, option prices or the date of the next report.";
export const WHY = "Why";
export const wrongBefore = (p) => `What would prove it wrong before ${dayShort(p.date)}`;
export const NOT_YOURS = "This analysis does not consider your positions, rules, or account.";
export const HOW = "How our analysis works";

/** On the chart. The two labels name a close, because a reason may name a high or a low from inside a day. */
export const closeLabel = (day, close) => `$${close >= 50 ? Math.round(close).toLocaleString("en-US") : close.toFixed(2)} close, ${dayShort(day)}`;
export const wrongLine = (w) => `Wrong on a close ${w.side} $${w.price}`;
export const projectionAlt = (r) =>
  `${r.chart ? `Daily closes from ${dayLong(r.chart[0][0])} to ${dayLong(r.chart.at(-1)[0])}, and our` : "Our"} projected price: ${r.projection.price} by ${dayShort(r.projection.date)}.`;

/** The two answers split at 3 months: the app's line, word for word. It stands under the stamp, and comes off when a price would. */
export const split = (p) => `No price for ${dayShort(p.date)}: the stock shows no clear direction.`;
/** No price for any other cause, and what stands in place of the split line once that is old. True on any day. */
export const none = (r) => `We have no projection to show for ${r.ticker} on this page.`;

/** Why a price came off, derived at build from the record. Its own date is months behind the 14 days, so it is never the cause. */
export function cause(r) {
  if (r.projection.expiresAt === r.asOf) return "around-last";
  return r.projection.expiresAt === r.reportNoticeFrom ? "report" : "age";
}

/** Takes the panel's place once the price is off. */
export function removed(r, why) {
  if (why === "report")
    return r.report
      ? `We removed our projection. It was made before ${r.company}’s ${dayShort(r.report.date)} report.`
      : `We removed our projection. ${r.company}’s next report is close or already out.`;
  if (why === "around-last") return `We show no projection from this analysis. It was made around ${r.company}’s last report.`;
  return "We removed our projection. This analysis is more than 14 days old.";
}

// ── The one action ──────────────────────────────────────────────────────────
export const RUN = "Run it now";
/** Two lines beside the button. The page's date is the reason to press; nothing promises how new the app's is. */
export const runNote = (r) => [`This page is from ${dayShort(etDay(r.asOf))}.`, "No account needed."];
export const runHref = (r) => `/go/try?ticker=${r.ticker}&utm_source=site&utm_medium=analysis&utm_campaign=${r.ticker}&at=analysis`;
export const ALL = "All stock analyses";

// ── Search and sharing. No projected price, ever. ───────────────────────────
export const title = (r) => `${r.company} (${r.ticker}) stock analysis | TwiceOver`;
export function description(r, moves = null) {
  const parts = [
    r.technicals && "the price against its 50-day and 200-day averages",
    r.technicals?.range52w && "its 52-week range",
    r.peers && "P/E and 3-month return against peers",
    r.sectorRegime?.length && "sector",
    r.macro?.length && "macro",
    r.filings && "SEC filings",
  ].filter(Boolean);
  const list = parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}` : parts[0];
  const also = moves?.rows.some((x) => x.move !== null) ? " Also how the price moved after recent earnings reports." : "";
  return `${r.company} (${r.ticker}) as of ${dayLong(etDay(r.asOf))}: ${list}.${also}`;
}
export const shareAlt = (r) => `${r.company} (${r.ticker}), analysis as of ${dayLong(etDay(r.asOf))}: its daily closes with the 50-day and 200-day averages.`;
/** The page's address as drawn in the card and the share image. The site serves these lowercase. */
export const address = (r) => `twiceover.io/analysis/${r.ticker.toLowerCase()}`;

export const INDEX = {
  title: "Stock analyses | TwiceOver",
  heading: "Stock analyses",
  description: "Dated analyses of single stocks: price and averages, peers, sector, macro and SEC filings. Run a fresh one with no account.",
  intro: "Each page is one analysis, dated. It shows the price against its averages, peers, sector, macro and SEC filings.",
  asOf: (iso) => `As of ${dayLong(iso)}`,
  report: (iso) => `Next report ${dayShort(iso)}`,
};
export const FOOTER_LINK = "Stock analyses";

// ── The app's copy-link control (twiceover-app, under the projected prices) ──
export const COPY = {
  button: (t) => `Copy link to ${t}`,
  note: (t) => `Links to ${t}, not to this analysis. What opens may differ.`,
  done: "Link copied",
  failed: "Couldn’t copy. Here is the link:",
};
