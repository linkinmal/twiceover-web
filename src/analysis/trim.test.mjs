/**
 * The trim: one raw capture to one published record (stock-analyst-platform#4594). The fixture is a made-up
 * stock (EXMP): its stream is written by hand to the frame contract, and its screen text is what the real app
 * printed for that stream (scripts/analysis/rehearse.mjs). Nothing in either is licensed data.
 */
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { EXMP } from "../../scripts/analysis/rehearse.mjs";
import { main as trimMain } from "../../scripts/analysis/trim.mjs";
import { Fault } from "./fault.mjs";
import { expiryOf, reportOf, trim } from "./trim.mjs";

const trimScript = fileURLToPath(new URL("../../scripts/analysis/trim.mjs", import.meta.url));
const fixtures = fileURLToPath(new URL("../../test-fixtures/analysis/", import.meta.url));
const BODY = readFileSync(join(fixtures, "EXMP.admission.ndjson"), "utf8");
const SCREEN = JSON.parse(readFileSync(join(fixtures, "EXMP.screen.json"), "utf8"));

const run = ({ body = BODY, screen = SCREEN, stock = EXMP, projectionOn = true } = {}) =>
  trim({ body, screen, stock, projectionOn, hashes: { admission: "sha256:a", screen: "sha256:s" } });

/** The stream with each line passed through `change`. */
const stream = (change) =>
  BODY.split("\n")
    .filter(Boolean)
    .map((l) => JSON.stringify(change(JSON.parse(l))))
    .join("\n") + "\n";
const frameOf = (section, change) =>
  stream((l) => {
    const frames = l.kind === "fact" ? [l.frame] : (l.frames ?? []);
    for (const f of frames) if (f.section === section) change(f);
    return l;
  });

/** The screen with every occurrence of `from` replaced, wherever the page printed it. */
function screenSays(from, to, screen = SCREEN) {
  const swap = (v) => (typeof v === "string" ? v.split(from).join(to) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, swap(x)])) : v);
  return swap(screen);
}

/** A thesis changed in the response and on the page alike, so only the rule under test can drop it. */
const NEAR_THESIS = "The price holds above the 50-day average of 46.10 and the three-month return of 12.4% leads the peer median.";
const withThesis = (text) => ({ body: frameOf("outlook", (f) => (f.payload.outlook[0].thesis = text)), screen: screenSays(NEAR_THESIS, text) });
const horizons = (r) => r.record.projection.horizons.map((h) => h.horizon);

describe("a Free capture of the real page", () => {
  it("becomes a record with the figures as the page printed them", () => {
    const { record, refused, warnings } = run();
    expect.soft(refused).toEqual([]);
    expect.soft(warnings).toEqual([]);
    expect.soft(record.asOfDisplay).toBe("4 Jan 2027, 14:12 ET");
    expect.soft(record.price).toEqual({ value: "$48.20", change: "+1.2%", time: "Jan 4, 14:12 ET" });
    expect.soft(record.technicals).toEqual({ rsi: "47", ma50: "46.10", ma200: "41.75", range52w: { low: "31.20", high: "55.40" } });
    expect.soft(record.fundamentals).toEqual({ marketCap: "$5.8B", peRatio: "19.20", eps: "2.51", fiscalYear: 2025 });
    expect.soft(record.peers.subjectReturn3m).toBe("+12.4%");
    expect.soft(record.peers.rows[1]).toEqual({ ticker: "PEERB", marketCap: "$3.4B", peRatio: "17.85", return3m: "−2.8%" });
    expect.soft(record.peers.returnMedian).toEqual({ median: "+6.2%", n: 3 });
    expect.soft(record.peers.peRatioMedian).toEqual({ median: "21.40", n: 3 });
    expect.soft(record.moves.rows[0]).toEqual({ sessions: 10, endedHigher: "54%", median: "+0.6%", low: "−3.1%", high: "+4.2%" });
    expect.soft(record.sensitivity.rows[0]).toEqual({ symbol: "XLI", against: "Sector ETF", beta: "1.14", correlation: "0.62" });
    expect.soft(record.macro.map((u) => u.source)).toEqual(["Federal Reserve", "Bureau of Labor Statistics"]);
    expect.soft(record.sectorRegime).toHaveLength(1);
    expect.soft(record.filings.rows).toHaveLength(1);
    expect.soft(record.projection.horizons.map((h) => [h.horizon, h.price, h.date])).toEqual([
      ["near", "$50.00", "2027-01-19"],
      ["mid", "$53.00", "2027-04-06"],
      ["far", "$45.00", "2027-07-07"],
    ]);
    // Fourteen days after the analysis comes first here.
    expect.soft(record.projection.horizons.map((h) => h.expiresAt)).toEqual(Array(3).fill("2027-01-18T19:12:00.000Z"));
    expect.soft(record.report).toEqual({ date: "2027-02-18", timing: "after the close", source: EXMP.next.source });
    expect.soft(record.credits).toEqual(["prices", "filings", "ai"]);
    // The records are public files of their own: they name no supplier, and clear no sentence of their own.
    expect.soft(JSON.stringify(record)).not.toMatch(/tiingo/i);
    expect.soft(record).not.toHaveProperty("cleared");
    expect.soft(record.leftOut).toEqual(["disclaimer", "macro", "macro-calendar", "omitted-layers"]);
    // The macro board never reaches the record, nor a barred index value.
    expect.soft(JSON.stringify(record)).not.toMatch(/14\.62|17\.35|6,?123|4\.18|FRED/);
    // Chart closes go out to the cent, no finer.
    expect.soft(record.chart.every(([, close]) => close === Math.round(close * 100) / 100)).toBe(true);
  });

  it("leaves the projections out, and their credit, with the projection switch off", () => {
    const { record } = run({ projectionOn: false });
    expect.soft(record.projection).toBeUndefined();
    expect.soft(record.credits).not.toContain("ai");
    expect.soft(JSON.stringify(record)).not.toContain("$50.00");
  });
});

describe("the whole capture is refused", () => {
  it.each([
    ["a Core profile label (omitted layers alone do not prove Free)", { body: stream((l) => (l.kind === "done" ? { ...l, profileLabel: "core profile" } : l)) }, /not a Free analysis/],
    ["no profile label at all", { body: stream((l) => (l.kind === "done" ? { kind: "done" } : l)) }, /not a Free analysis/],
    ["a paid section in the stream", { body: BODY + JSON.stringify({ kind: "fact", frame: { section: "news", health: "ok", payload: {} } }) + "\n" }, /paid section "news"/],
    ["a fund", { body: BODY + JSON.stringify({ kind: "fact", frame: { section: "fund-facts", health: "ok", payload: {} } }) + "\n" }, /operating companies only/],
    ["an unfinished response", { body: BODY.split("\n").slice(0, 5).join("\n") }, /incomplete/],
    ["a stream that ended in an error", { body: BODY + '{"kind":"error","reason":"synthesis"}\n' }, /ended in an error/],
    ["a capture of another stock", { screen: { ...SCREEN, ticker: "JPM" } }, /capture is of another stock, not EXMP/],
    ["a price the page printed differently", { screen: screenSays("$48.20", "$48.25") }, /does not print the price/],
    ["two averages the page printed the other way round", { screen: screenSays("50-DMA\n46.10", "50-DMA\n41.75") }, /does not print the 50-day average/],
    ["a peer's row that does not match", { screen: screenSays("$3.4B\t17.85", "$3.4B\t19.85") }, /does not print the row of peer 2/],
    ["a moves row that does not match", { screen: screenSays("54%\t+0.6%", "54%\t+6.0%") }, /does not print row 1 of how it has moved/],
    ["earnings per share the page printed differently", { screen: screenSays("$2.51", "$2.15") }, /does not print the EPS/],
    ["a date on the outlook that is not the analysis's", { screen: screenSays("as of 4 Jan 2027, 14:12 ET", "as of 3 Jan 2027, 14:12 ET") }, /analysis's own time/],
    ["no source for the next report date", { stock: { ...EXMP, next: { ...EXMP.next, source: null } } }, /no next report date/],
    ["a report source on a host that is not listed", { stock: { ...EXMP, next: { ...EXMP.next, source: "https://example.com/ir" } } }, /no next report date/],
    ["no last report date", { stock: { ...EXMP, last: null } }, /no last report date/],
  ])("%s", (_name, input, why) => {
    expect(() => run(input)).toThrow(why);
  });
});

// The app prints it as money since 26 December; the response and the record hold the bare figure.
describe("earnings per share, as the app prints it", () => {
  it.each([
    ["18", "$18.00"],
    ["-0.65", "-$0.65"],
    ["0.4175", "$0.4175"],
    ["1234.5", "$1,234.50"],
  ])("%s is found as %s", (eps, printed) => {
    const r = run({ body: frameOf("fundamentals", (f) => (f.payload.fundamentals.eps = eps)), screen: screenSays("$2.51", printed) });
    expect(r.record.fundamentals.eps).toBe(eps);
  });
});

// Security's C1 (stock-analyst-platform#4766): the job that runs the trim has a public log.
describe("no reason repeats what was captured", () => {
  const S = "zzSECRETzz";
  const add = (l) => ({ body: `${BODY}${JSON.stringify(l)}\n` });
  it.each([
    ["the reason a stream ended", add({ kind: "error", status: 502, reason: S })],
    ["a line's kind", add({ kind: S })],
    ["a profile label", { body: stream((l) => (l.kind === "done" ? { ...l, profileLabel: S } : l)) }],
    ["another stock's name", { screen: { ...SCREEN, ticker: S } }],
    ["the price", { body: frameOf("snapshot", (f) => (f.payload.price = S)) }],
    ["an average", { body: frameOf("technicals", (f) => (f.payload.technicals.ma50 = S)) }],
    ["the 52-week range", { body: frameOf("technicals", (f) => (f.payload.technicals.range52w.low = S)) }],
    ["a row of moves", { body: frameOf("technicals", (f) => (f.payload.moveProfile.rows[0].sessions = S)) }],
    ["earnings per share", { body: frameOf("fundamentals", (f) => (f.payload.fundamentals.eps = S)) }],
    ["the peers' stock", { body: frameOf("sector", (f) => (f.payload.sector.ticker = S)) }],
    ["the sector", { body: frameOf("sector", (f) => (f.payload.sector.sector = S)) }],
    ["a peer", { body: frameOf("sector", (f) => (f.payload.sector.comparison.peers[0].ticker = S)) }],
    ["the sensitivity's stock", { body: frameOf("market-sensitivity", (f) => (f.payload.marketSensitivity.subject = S)) }],
    ["a sensitivity row", { body: frameOf("market-sensitivity", (f) => (f.payload.marketSensitivity.rows[0].ticker = S)) }],
    ["a paragraph the page does not show", { body: frameOf("macro-narrative", (f) => (f.payload.units[0].text = S)) }],
  ])("when it refuses the capture over %s", (_name, input) => {
    let said;
    try {
      run(input);
    } catch (e) {
      said = e;
    }
    expect(said).toBeInstanceOf(Fault);
    expect(said.message).not.toContain(S);
  });

  it.each([
    ["a section's health", { body: frameOf("news-filings", (f) => (f.health = S)) }],
    ["a credit", { body: frameOf("news-filings", (f) => (f.attribution = S)) }],
    ["a citation", { body: frameOf("outlook", (f) => (f.payload.outlook[0].citations = [{ role: `vix-${S}` }])) }],
    ["a thesis", withThesis(`The VIX${S} is at 14.`)],
    ["a filing's link", { body: frameOf("news-filings", (f) => (f.payload.filings[0].url = `https://${S}.example`)) }],
  ])("when it leaves out a part over %s", (_name, input) => {
    const { refused, warnings } = run(input);
    const said = [...refused.map((r) => `${r.section}: ${r.why}`), ...warnings];
    expect(said).not.toEqual([]);
    expect(said.join("\n")).not.toContain(S);
  });
});

describe("prose that may not be published takes its block off, and is never edited", () => {
  it.each([
    ["a web address", "Read more at evil.example.com for the full case above 46.10."],
    ["an email address", "Write to desk@example.org about the 46.10 average."],
    ["a phone number", "Call (212) 555-0147 about the 46.10 average."],
    ["a value beside the VIX", "With the VIX at 14 the price holds above 46.10."],
    ["a repeated index level", "The index near 6,123.45 frames a price above 46.10."],
    ["a web address in circled letters", "Read more at \u24D4\u24E5\u24D8\u24DB.\u24D2\u24DE\u24DC for the full case above 46.10."],
    ["a value beside the VIX, in circled letters", "With the \u24CB\u24BE\u24CD at 14 the price holds above 46.10."],
    ["a value beside a spread", "Credit spreads of 3 points leave the price above 46.10."],
    // The cautious reading: any other figure in a sentence that names the index refuses it.
    ["the stock's own level in a sentence that names the index", "Above 46.10, the price would outrun the S&P 500."],
  ])("a thesis carrying %s drops its whole horizon", (_name, text) => {
    const r = run(withThesis(text));
    expect.soft(horizons(r)).toEqual(["mid", "far"]);
    expect.soft(r.refused).toEqual([expect.objectContaining({ section: "outlook near", text: expect.stringContaining(text) })]);
    expect.soft(JSON.stringify(r.record)).not.toContain(text);
  });

  it("keeps a thesis whose dots and fractions fold to other signs: they make no address and no value", () => {
    const r = run(withThesis("Demand holds\u2026AI orders among them\u2026 and the price stays 1\u00BD points above 46.10."));
    expect.soft(horizons(r)).toEqual(["near", "mid", "far"]);
    expect.soft(r.refused).toEqual([]);
  });

  it("keeps a thesis that names an index without stating a figure beside it", () => {
    const r = run(withThesis("The price would outrun the S&P 500 over the next 3 months if the sector holds."));
    expect.soft(horizons(r)).toEqual(["near", "mid", "far"]);
    expect.soft(r.refused).toEqual([]);
  });

  it("drops a horizon whose citations name a barred reading, and a unit that links outside the allow-list", () => {
    const body = stream((l) => {
      if (l.kind === "ai-composite") l.frames[0].payload.outlook[1].citations = [{ role: "vxvcls-level" }];
      if (l.kind === "fact" && l.frame.section === "macro-narrative") l.frame.payload.units[1].attributionUrl = "https://bls.gov.evil.example/cpi";
      return l;
    });
    const r = run({ body });
    expect.soft(horizons(r)).toEqual(["near", "far"]);
    expect.soft(r.record.macro.map((u) => u.source)).toEqual(["Federal Reserve"]);
    expect.soft(r.refused.map((x) => x.why)).toEqual(["links to a host outside the allow-list", "cites a barred reading (vxvcls)"]);
  });

  it("keeps a block that names the index with its trade mark", () => {
    const r = run(withThesis("The price would outrun the S&P 500™ over the next 3 months if the sector holds."));
    expect.soft(horizons(r)).toEqual(["near", "mid", "far"]);
    expect.soft(r.refused).toEqual([]);
  });

  it("keeps script-shaped text as text, to be escaped by the page", () => {
    const hostile = 'Orders "</script><img src=x onerror=alert(1)>" were flat.';
    const body = frameOf("sector-narrative", (f) => (f.payload.units[0].text = hostile));
    const r = run({ body, screen: screenSays("Orders for factory equipment were little changed, and suppliers described longer approval times.", hostile) });
    expect(r.record.sectorRegime.map((u) => u.text)).toEqual([hostile]);
  });

  it("drops a filing that does not link sec.gov, and omits categories a Free reader is not shown", () => {
    const body = frameOf("news-filings", (f) => {
      f.payload.filings[0].url = "https://example.com/x";
      f.payload.filings.push({ url: "https://www.sec.gov/y", headline: "Officer change", publishedAt: "2026-12-01T00:00:00Z", category: "management" });
    });
    const r = run({ body });
    expect.soft(r.record.filings.rows).toEqual([]);
    expect.soft(r.refused.map((x) => x.section)).toEqual(["news-filings"]);
  });
});

describe("a horizon the card cannot vouch for is dropped", () => {
  it.each([
    ["its price differs from the response", screenSays("$50.00", "$51.00")],
    ["its date is not a horizon date", screenSays("≈ JAN 19", "≈ JUN 19")],
    ["its dialog never opened", { ...SCREEN, horizons: { ...SCREEN.horizons, near: { card: SCREEN.horizons.near.card, dialog: null } } }],
  ])("%s", (_name, screen) => {
    const r = run({ screen });
    expect.soft(horizons(r)).not.toContain("near");
    expect.soft(r.refused.map((x) => x.section)).toContain("outlook near");
  });
});

describe("when a projection comes off", () => {
  const asOf = "2027-01-04T19:12:00.000Z";
  const far = "2027-12-31T05:00:00.000Z";
  it.each([
    ["the day after its own date, in New York", { asOf, date: "2027-01-12", cutAt: far }, "2027-01-13T05:00:00.000Z"],
    ["the report day, when that is sooner", { asOf, date: "2027-04-06", cutAt: "2027-01-14T05:00:00.000Z" }, "2027-01-14T05:00:00.000Z"],
    ["14 days after the analysis, when nothing else came first", { asOf, date: "2027-04-06", cutAt: far }, "2027-01-18T19:12:00.000Z"],
  ])("%s", (_name, input, at) => {
    expect(expiryOf({ ...input, afterLastReport: true })).toBe(at);
  });

  it("is off from the start when the analysis may predate the last report", () => {
    expect(expiryOf({ asOf, date: "2027-04-06", cutAt: far, afterLastReport: false })).toBe(asOf);
    const stale = run({ stock: { ...EXMP, last: { ...EXMP.last, date: "2027-01-04" } } });
    expect.soft(stale.record.projection.horizons.map((h) => h.expiresAt)).toEqual(Array(3).fill(asOf));
    expect.soft(stale.warnings).toEqual([expect.stringContaining("on or before the last report day")]);
  });

  // Otherwise the page would say the figures are from before a report that was already out.
  it.each([
    ["is made on the day the company announced", "2027-01-04"],
    ["is made after that day", "2026-12-30"],
  ])("refuses an analysis that %s, until that report is in the data", (_name, date) => {
    expect(() => run({ stock: { ...EXMP, next: { ...EXMP.next, date } } })).toThrow(/once EXMP's report is in src\/data\/report-moves/);
  });

  it("cuts an unannounced stock at the hand-entered day and prints no date", () => {
    const stock = { ...EXMP, next: { announced: false, cutDate: "2027-01-11", source: EXMP.next.source } };
    expect.soft(reportOf(stock)).toEqual({ cutAt: "2027-01-11T05:00:00.000Z", lastOver: "2026-11-06T05:00:00.000Z", printed: null });
    const { record } = run({ stock });
    expect.soft(record.report).toBeNull();
    expect.soft(record.projection.horizons[0].expiresAt).toBe("2027-01-11T05:00:00.000Z");
  });
});

describe("the trim command", () => {
  let dir;
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  const capture = (body = BODY, screen = SCREEN) => {
    dir = mkdtempSync(join(tmpdir(), "trim-"));
    const at = join(dir, "captures", "EXMP", "2027-01-04T19-13-00-000Z");
    mkdirSync(at, { recursive: true });
    writeFileSync(join(at, "admission.ndjson"), body);
    writeFileSync(join(at, "screen.json"), JSON.stringify(screen));
    return at;
  };
  const argv = () => ["--ticker", "EXMP", "--captures", join(dir, "captures"), "--out", join(dir, "records")];

  it("writes the record, and puts refused text beside the raw capture rather than on the console", () => {
    const bad = withThesis("Write to desk@example.org about the 46.10 average.");
    const at = capture(bad.body, bad.screen);
    const lines = [];
    trimMain(argv(), { stocks: [EXMP], log: (l) => lines.push(l) });
    expect.soft(JSON.parse(readFileSync(join(dir, "records", "EXMP.json"), "utf8")).ticker).toBe("EXMP");
    expect.soft(readFileSync(join(at, "refused.txt"), "utf8")).toContain("desk@example.org");
    // Security P-5: whoever runs the command, an agent included, is not handed captured text.
    expect.soft(lines.join("\n")).not.toContain("desk@example.org");
    expect.soft(lines.join("\n")).toContain("outlook near: carries an email address");
  });

  it("prints no figure of the analysis, and counts a section it does not know rather than name it", () => {
    capture(`${BODY}${JSON.stringify({ kind: "fact", frame: { section: "zz-new", health: "ok", payload: {} } })}\n`);
    const lines = [];
    trimMain(argv(), { stocks: [EXMP], log: (l) => lines.push(l) });
    expect.soft(lines.join("\n")).not.toMatch(/\$\d|zz-new/);
    expect.soft(lines.join("\n")).toContain("Left out: disclaimer, macro, macro-calendar, omitted-layers, 1 this code does not know");
  });

  it("says that a raw capture does not parse, and not what is in it", () => {
    const at = capture();
    writeFileSync(join(at, "screen.json"), "zzSECRETzz");
    const { status, stderr } = spawnSync(process.execPath, [trimScript, "--ticker", "JPM", "--capture", at, "--out", join(dir, "records")], { encoding: "utf8" });
    expect.soft(status).toBe(1);
    expect.soft(stderr).toMatch(/^Trim: SyntaxError at trim\.mjs:\d+\n$/);
  });

  it("refuses a stock that is not on the list", () => {
    capture();
    expect(() => trimMain(argv(), { log: () => {} })).toThrow(/--ticker must name a stock/);
  });
});
