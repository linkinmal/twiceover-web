/**
 * The trim: one raw capture to one published record (stock-analyst-platform#4594). The fixture is a made-up
 * stock (EXMP): its streams are the work of the app's own server code, and its screen text is what the live app
 * printed for them (scripts/analysis/rehearse.mjs). Nothing in either is licensed data.
 */
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { EXMP, screenOf, streamOf, trimmed } from "../../test-fixtures/analysis/exmp.mjs";
import { main as trimMain } from "../../scripts/analysis/trim.mjs";
import { Fault } from "./fault.mjs";
import { expiryOf, reportOf, trim } from "./trim.mjs";

const trimScript = fileURLToPath(new URL("../../scripts/analysis/trim.mjs", import.meta.url));
const BODY = streamOf("call");
const SCREEN = screenOf("call");

const run = ({ body = BODY, screen = SCREEN, stock = EXMP, projectionOn = true } = {}) =>
  trim({ body, screen, stock, projectionOn, hashes: { admission: "sha256:a", screen: "sha256:s" } });

/** The stream with each line passed through `change`. */
const stream = (change) =>
  BODY.split("\n")
    .filter(Boolean)
    .map((l) => JSON.stringify(change(JSON.parse(l))))
    .join("\n") + "\n";
const framesOf = (l, section) => (l.kind === "fact" ? [l.frame] : (l.frames ?? [])).filter((f) => f.section === section);
/** The stream with one section changed: the last of its frames, which is the one that counts. The app sends some twice. */
const frameOf = (section, change) => {
  let left = BODY.split("\n").filter(Boolean).flatMap((l) => framesOf(JSON.parse(l), section)).length;
  return stream((l) => {
    for (const f of framesOf(l, section)) if (--left === 0) change(f);
    return l;
  });
};

/** The screen with every occurrence of `from` replaced, wherever the page printed it. */
function screenSays(from, to, screen = SCREEN) {
  const swap = (v) => (typeof v === "string" ? v.split(from).join(to) : Array.isArray(v) ? v.map(swap) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, swap(x)])) : v);
  return swap(screen);
}
/** The one page as it was read, with some of its parts changed. */
const onPage = (more, screen = SCREEN) => ({ ...screen, outlook: { ...screen.outlook, ...more } });
/** The Outlook of the response: `change` is given its payload and its 3-month entry. */
const outlookOf = (change) => frameOf("outlook", (f) => change(f.payload, f.payload.outlook.find((h) => h.horizon === "mid"), f));

/** A thesis changed in the response and on the page alike, so only the rule under test can drop it. */
const withThesis = (text) => ({ body: outlookOf((_p, mid) => (mid.thesis = text)), screen: onPage({ parts: [{ heading: "Why", paragraphs: [text] }, SCREEN.outlook.parts[1]] }) });

describe("a Free capture of the real page", () => {
  it("becomes a record with the figures as the page printed them", () => {
    const { record, refused, warnings } = run();
    expect.soft(refused).toEqual([]);
    expect.soft(warnings).toEqual([]);
    expect.soft(record.asOfDisplay).toBe("Jan 4, 2027, 14:12 ET");
    expect.soft(record.price).toEqual({ value: "$48.20", change: "+0.2%", time: "Dec 31, 2026 close" });
    expect.soft(record.technicals).toEqual({ rsi: "57.31", ma50: "50.28", ma200: "49.60", range52w: { low: "42.62", high: "56.80" } });
    expect.soft(record.fundamentals).toEqual({ marketCap: "$5.8B", peRatio: "19.28", eps: "2.5", fiscalYear: 2025 });
    expect.soft(record.peers.subjectReturn3m).toBe("−9.1%");
    expect.soft(record.peers.rows[1]).toEqual({ ticker: "PEERB", marketCap: "$3.4B", peRatio: "17.81", return3m: "−11.2%" });
    expect.soft(record.peers.returnMedian).toEqual({ median: "−6.3%", n: 3 });
    expect.soft(record.peers.peRatioMedian).toEqual({ median: "21.41", n: 3 });
    expect.soft(record.moves.rows[0]).toEqual({ sessions: 10, endedHigher: "53.8%", median: "+0.5%", low: "−2.1%", high: "+3.0%" });
    expect.soft(record.sensitivity.rows[0]).toEqual({ symbol: "XLI", against: "Sector ETF", beta: "1.07", correlation: "0.55" });
    expect.soft(record.macro.map((u) => u.source)).toEqual(["Federal Reserve", "Bureau of Labor Statistics"]);
    expect.soft(record.sectorRegime).toHaveLength(1);
    expect.soft(record.filings.rows).toHaveLength(1);
    expect.soft(record.projection).toEqual({
      word: "Bullish",
      percent: "+10%",
      from: "$48.20",
      // The day of that close. The analysis was made on Jan 4.
      fromDay: "2026-12-31",
      price: "$53",
      date: "2027-04-06",
      reason: SCREEN.outlook.parts[0].paragraphs,
      condition: "A close below $42.62, the 52-week low, would mean the recovery has failed.",
      wrong: { side: "below", price: "42.62" },
      // Fourteen days after the analysis comes first here.
      expiresAt: "2027-01-18T19:12:00.000Z",
    });
    expect.soft(record.projection.reason).toHaveLength(2);
    // Nothing of the app's 2-week and 6-month prices goes with it.
    expect.soft(JSON.stringify(record)).not.toMatch(/49\.69|\$55|December low|order data is flat/);
    expect.soft(record.report).toEqual({ date: "2027-02-18", timing: "after the close", source: EXMP.next.source });
    expect.soft(record.credits).toEqual(["prices", "filings", "ai"]);
    // The records are public files of their own: they name no supplier, and clear no sentence of their own.
    expect.soft(JSON.stringify(record)).not.toMatch(/tiingo/i);
    expect.soft(record).not.toHaveProperty("cleared");
    expect.soft(record.leftOut).toEqual(["disclaimer", "five-years", "macro", "macro-calendar", "omitted-layers", "outlook-progress"]);
    // The macro board never reaches the record, nor a barred index value.
    expect.soft(JSON.stringify(record)).not.toMatch(/14\.62|17\.35|6,?123|4\.18|FRED/);
    // Chart closes go out to the cent, no finer.
    expect.soft(record.chart.every(([, close]) => close === Math.round(close * 100) / 100)).toBe(true);
  });

  it("leaves the projection out, and its credit, with the projection switch off", () => {
    const { record } = run({ projectionOn: false });
    expect.soft(record.projection).toBeUndefined();
    expect.soft(record.credits).not.toContain("ai");
    expect.soft(JSON.stringify(record)).not.toMatch(/\$53|Bullish/);
  });

  it("is the same from the copy the app kept, which comes on one line", () => {
    const { manifestRef: _m, raw: _r, leftOut: _l, ...again } = trimmed("call-again").record;
    expect(run().record).toMatchObject(again);
  });

  it("is what the page's own fixture holds", () => {
    const page = JSON.parse(readFileSync(new URL("../../test-fixtures/analysis/records/EXMP.json", import.meta.url), "utf8"));
    expect({ ...run().record, raw: null }).toEqual({ ...page, raw: null });
  });
});

// The app's two answers disagree at three months, or there is no answer (ADR 1201 Amendment 3, point 4).
describe("a capture with no 3-month price", () => {
  it.each(["split", "split-2-weeks"])("%s: the record holds the split and its date, and nothing of either answer", (name) => {
    const { record, refused, warnings } = trimmed(name);
    expect.soft(record.projection).toEqual({ split: true, date: "2027-04-06", expiresAt: "2027-01-18T19:12:00.000Z" });
    expect.soft([refused, warnings]).toEqual([[], []]);
    expect.soft(record.credits).toEqual(["prices", "filings", "ai"]);
    // Not the cases, not the closes that would decide it, not the 2-week call.
    expect.soft(JSON.stringify(record)).not.toMatch(/ullish|earish|56\.13|49\.69|46\.90|Orders have held up|October high|longer approval times, and/);
  });

  it("none: an empty projection, and no credit to our AI", () => {
    const { record, refused, warnings } = trimmed("none");
    expect.soft(record.projection).toEqual({});
    expect.soft([refused, warnings]).toEqual([[], []]);
    expect.soft(record.credits).toEqual(["prices", "filings"]);
  });

  it("the app's notice that there is no price at any date is the same", () => {
    const body = outlookOf((p) => {
      delete p.page;
      for (const h of p.outlook) h.projection = null;
    });
    expect(run({ body, screen: { ...SCREEN, outlook: null } }).record.projection).toEqual({});
  });

  it("a split that turns on the next report has no sentence here, so no line claims it", () => {
    const screen = screenOf("split");
    const body = streamOf("split").replace('"split":{', '"split":{"turnsOnReport":true,');
    const r = trim({ body, screen, stock: EXMP, projectionOn: true, hashes: {} });
    expect.soft(r.record.projection).toEqual({});
    expect.soft(r.refused).toEqual([expect.objectContaining({ section: "outlook", why: expect.stringContaining("next report") })]);
  });
});

// The app is then showing something these pages were not built for, or the reader no longer finds what it reads.
describe("the capture is refused over the Outlook when", () => {
  it("the response is the three cards the app drew until 26 December", () => {
    expect(() => trimmed("cards")).toThrow(/analysis's own time/);
    // The rule itself, with the time as the app prints it now.
    expect(() => run({ body: outlookOf((p) => delete p.page) })).toThrow(/a projected price and no one-page Outlook/);
    // Not while the projection is off: the evidence stands without it.
    expect(run({ body: outlookOf((p) => delete p.page), projectionOn: false }).record.projection).toBeUndefined();
  });

  it.each([
    ["the page shows no one-page Outlook", { screen: { ...SCREEN, outlook: null } }, /the page shows none/],
    ["the word differs", { screen: onPage({ word: "Bearish" }) }, /does not print its word/],
    ["the starting price differs", { screen: onPage({ from: "$48.02" }) }, /the price it starts from/],
    ["the price differs", { screen: onPage({ price: "$55" }) }, /the projected price/],
    ["the price is not found on the page", { screen: onPage({ price: null }) }, /the projected price/],
    ["the percentage differs", { screen: onPage({ percent: "−10%" }) }, /the percentage/],
    ["a paragraph of the reason is missing", { screen: onPage({ parts: [{ heading: "Why", paragraphs: SCREEN.outlook.parts[0].paragraphs.slice(0, 1) }, SCREEN.outlook.parts[1]] }) }, /the reason/],
    ["the condition is not found on the page", { screen: onPage({ parts: SCREEN.outlook.parts.slice(0, 1) }) }, /the condition/],
    ["the date is not about three months out", { screen: onPage({ by: "by Jan 19" }) }, /about three months out/],
    ["the date is not one", { screen: onPage({ by: null }) }, /about three months out/],
    ["the word is one the app did not have", { body: outlookOf((p) => (p.page.call.word = "Mixed")), screen: onPage({ word: "Mixed" }) }, /not one of the app's five/],
    ["the starting price has no day", { body: outlookOf((p) => delete p.base) }, /a date that is not one/],
    ["there is no 3-month price and the page does not say so", { body: outlookOf((p) => delete p.page.prices.mid) }, /does not say so/],
  ])("%s", (_name, input, why) => {
    expect(() => run(input)).toThrow(why);
  });
});

describe("the app's digits", () => {
  const priced = (mid, percent, printed) => run({ body: outlookOf((p) => Object.assign(p.page, { prices: { mid }, call: { word: "Slightly bearish", percent } })), screen: onPage({ word: "Slightly bearish", price: printed, percent }) }).record.projection;

  it("are copied: cents where it prints them, separators, its minus sign, and no close that would prove it wrong", () => {
    expect.soft(priced("1160", "−7.0%", "$1,160")).toMatchObject({ price: "$1,160", percent: "−7.0%", wrong: null });
    expect.soft(priced("48.75", "No change", "$48.75")).toMatchObject({ price: "$48.75", percent: "No change" });
  });

  it("take the New York day of a price during trading", () => {
    // 01:30 UTC is still the evening before there.
    const body = outlookOf((p) => (p.base.priceAt = { kind: "intraday", asOf: "2027-01-05T01:30:00.000Z" }));
    expect(run({ body }).record.projection.fromDay).toBe("2027-01-04");
  });
});

// Found on the first real page (26 December): the Fed's paragraph said December 9 and its source line Dec 8.
describe("the day a source put on what it published", () => {
  const dated = (publishedAt) => run({ body: frameOf("macro-narrative", (f) => (f.payload.units[0].publishedAt = publishedAt)) }).record.macro[0].date;

  it.each([
    ["2026-12-09T00:00:00.000Z", "2026-12-09"],
    ["2026-12-09T00:00:00Z", "2026-12-09"],
    ["2026-12-09T00:30:00.000Z", "2026-12-08"],
    ["2026-12-09T15:00:00.000Z", "2026-12-09"],
  ])("%s is %s", (published, day) => {
    expect(dated(published)).toBe(day);
  });

  it("holds for a filing too", () => {
    const r = run({ body: frameOf("news-filings", (f) => (f.payload.filings[0].publishedAt = "2026-12-01T00:00:00Z")) });
    expect(r.record.filings.rows[0].date).toBe("2026-12-01");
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
    ["two averages the page printed the other way round", { screen: screenSays("50-DMA\n50.28", "50-DMA\n49.60") }, /does not print the 50-day average/],
    ["a peer's row that does not match", { screen: screenSays("$3.4B\t17.81", "$3.4B\t19.81") }, /does not print the row of peer 2/],
    ["a moves row that does not match", { screen: screenSays("53.8%\t+0.5%", "53.8%\t+5.0%") }, /does not print row 1 of how it has moved/],
    ["earnings per share the page printed differently", { screen: screenSays("$2.50", "$2.05") }, /does not print the EPS/],
    ["a date on the outlook that is not the analysis's", { screen: screenSays("Jan 4, 2027, 14:12 ET", "Jan 3, 2027, 14:12 ET") }, /analysis's own time/],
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
    const r = run({ body: frameOf("fundamentals", (f) => (f.payload.fundamentals.eps = eps)), screen: screenSays("$2.50", printed) });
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
    ["the call's word", { body: outlookOf((p) => (p.page.call.word = S)) }],
    ["the call's word, printed alike", { body: outlookOf((p) => (p.page.call.word = S)), screen: onPage({ word: S }) }],
    ["the projected price", { body: outlookOf((p) => (p.page.prices.mid = S)) }],
    ["the projection's reason", { body: outlookOf((_p, mid) => (mid.thesis = S)) }],
    ["the close that would prove it wrong", { body: outlookOf((p) => (p.page.call.wrong.price = S)) }],
    ["the Outlook's date", { screen: onPage({ by: S }) }],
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
    ["a citation", { body: outlookOf((_p, mid) => (mid.citations = [{ role: `vix-${S}` }])) }],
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
  ])("a thesis carrying %s takes the whole projection off", (_name, text) => {
    const r = run(withThesis(text));
    expect.soft(r.record.projection).toEqual({});
    expect.soft(r.refused).toEqual([expect.objectContaining({ section: "outlook", text: expect.stringContaining(text) })]);
    expect.soft(JSON.stringify(r.record)).not.toContain(text);
  });

  it("keeps a thesis whose dots and fractions fold to other signs: they make no address and no value", () => {
    const r = run(withThesis("Demand holds\u2026AI orders among them\u2026 and the price stays 1\u00BD points above 46.10."));
    expect.soft(r.record.projection.price).toBe("$53");
    expect.soft(r.refused).toEqual([]);
  });

  it("keeps a thesis that names an index without stating a figure beside it", () => {
    const r = run(withThesis("The price would outrun the S&P 500 over the next 3 months if the sector holds."));
    expect.soft(r.record.projection.price).toBe("$53");
    expect.soft(r.refused).toEqual([]);
  });

  it("drops a projection whose citations name a barred reading, and a unit that links outside the allow-list", () => {
    const body = stream((l) => {
      if (l.kind === "ai-composite") for (const f of l.frames) for (const h of f.payload.outlook ?? []) if (h.horizon === "mid") h.citations = [{ role: "vxvcls-level" }];
      if (l.kind === "fact" && l.frame.section === "macro-narrative") l.frame.payload.units[1].attributionUrl = "https://bls.gov.evil.example/cpi";
      return l;
    });
    const r = run({ body });
    expect.soft(r.record.projection).toEqual({});
    expect.soft(r.record.macro.map((u) => u.source)).toEqual(["Federal Reserve"]);
    expect.soft(r.refused.map((x) => x.why)).toEqual(["links to a host outside the allow-list", "cites a barred reading (vxvcls)"]);
  });

  it("keeps a block that names the index with its trade mark", () => {
    const r = run(withThesis("The price would outrun the S&P 500™ over the next 3 months if the sector holds."));
    expect.soft(r.record.projection.price).toBe("$53");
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

describe("when the projection comes off", () => {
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
    expect.soft(stale.record.projection.expiresAt).toBe(asOf);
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
    expect.soft(record.projection.expiresAt).toBe("2027-01-11T05:00:00.000Z");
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
    expect.soft(lines.join("\n")).toContain("outlook: carries an email address");
  });

  it("prints no figure of the analysis, and counts a section it does not know rather than name it", () => {
    capture(`${BODY}${JSON.stringify({ kind: "fact", frame: { section: "zz-new", health: "ok", payload: {} } })}\n`);
    const lines = [];
    trimMain(argv(), { stocks: [EXMP], log: (l) => lines.push(l) });
    expect.soft(lines.join("\n")).not.toMatch(/\$\d|zz-new/);
    expect.soft(lines.join("\n")).toContain("Left out: disclaimer, five-years, macro, macro-calendar, omitted-layers, outlook-progress, 1 this code does not know");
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
