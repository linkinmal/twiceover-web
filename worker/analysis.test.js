// The stock pages as served (stock-analyst-platform#4594). Every test passes its own clock.
import { afterEach, describe, expect, it, vi } from "vitest";
import { applyClock, fromSearch, livePage, runHref, tagRunLinks } from "./analysis.js";
import worker, { buildAppRedirect, campaignMayCross, GO_DESTINATIONS, pressPath } from "./index.js";

const at = (iso) => Date.parse(iso);

/** A page as the template marks one: two dated prices, what replaces them, and a page's age. */
const PAGE = `<!doctype html><html><head><title>EXMP</title></head><body>
<!-- <div data-until="not a tag"> -->
<section data-nosnippet data-until="2027-01-20T05:00:00Z">
  <h2>Our projection</h2>
  <svg viewBox="0 0 1 1"><path d="M0 0"/><svg><g></g></svg></svg>
  <ul>
    <li data-until="2027-01-13T05:00:00Z"><div><b>$50.00</b><br></div></li>
    <li data-until="2027-01-20T05:00:00Z"><div title="a > b"><b>$53.00</b></div></li>
  </ul>
</section>
<p data-from="2027-01-20T05:00:00Z">No current projection.</p>
<div data-from="2027-01-12T05:00:00Z">Run <span data-age-since="2027-01-04T19:12:00Z">some</span> days ago.</div>
<a data-run="EXMP" rel="nofollow" href="/go/try?ticker=EXMP&#38;utm_source=site&#38;utm_medium=analysis&#38;utm_campaign=EXMP&#38;at=analysis">Run it now</a>
</body></html>`;

describe("applyClock", () => {
  it("takes each expired block out of the HTML, not just out of sight", () => {
    const before = applyClock(PAGE, at("2027-01-05T00:00:00Z"));
    expect.soft(before).toContain("$50.00");
    expect.soft(before).toContain("$53.00");
    expect.soft(before).not.toContain("No current projection.");
    expect.soft(before).not.toContain("days ago");

    const one = applyClock(PAGE, at("2027-01-13T05:00:00Z"));
    expect.soft(one).not.toContain("$50.00");
    expect.soft(one).toContain("$53.00");
    expect.soft(one).toContain("Run <span data-age-since=\"2027-01-04T19:12:00Z\">9</span> days ago.");

    const none = applyClock(PAGE, at("2027-01-20T05:00:00Z"));
    expect.soft(none).not.toMatch(/\$5\d\.00|Our projection|<svg|<ul/);
    expect.soft(none).toContain("No current projection.");
    expect.soft(none).toContain("</body></html>");
  });

  it("treats a marker it cannot read as expired, and refuses a block with no end", () => {
    expect.soft(applyClock('<p data-until="soon">$1.00</p>x', 0)).toBe("x");
    expect.soft(() => applyClock('<div data-until="2027-01-01T00:00:00Z"><div></div>', at("2027-02-01T00:00:00Z"))).toThrow(/no closing tag/);
  });
});

describe("Run it now", () => {
  it.each([
    ["https://www.google.com/", true],
    ["https://www.google.co.uk/", true],
    ["https://cn.bing.com/search?q=x", true],
    ["https://duckduckgo.com/", true],
    ["https://uk.search.yahoo.com/", true],
    ["https://search.brave.com/", true],
    ["https://www.ecosia.org/", true],
    ["android-app://com.google.android.googlequicksearchbox/", true],
    ["https://mail.google.com/", false],
    ["https://google.com.evil.example/", false],
    ["https://chatgpt.com/", false],
    ["", false],
    ["not a url", false],
  ])("reads %j as a search arrival: %s", (referer, search) => {
    expect(fromSearch(referer)).toBe(search);
  });

  it("writes the reader's tags into the button and nothing else", () => {
    const out = tagRunLinks(PAGE, { source: "qa", medium: "analysis-search" });
    expect.soft(out).toContain('href="/go/try?ticker=EXMP&#38;utm_source=qa&#38;utm_medium=analysis-search&#38;utm_campaign=EXMP&#38;at=analysis"');
    expect.soft(out.replace(/href="[^"]*"/, "")).toBe(PAGE.replace(/href="[^"]*"/, ""));
    expect.soft(runHref("EXMP")).toBe("/go/try?ticker=EXMP&utm_source=site&utm_medium=analysis&utm_campaign=EXMP&at=analysis");
  });

  const served = (query = "", referer = null) =>
    livePage(new Response(PAGE, { headers: { "content-type": "text/html", etag: '"v1"', "last-modified": "Mon" } }), {
      searchParams: new URLSearchParams(query),
      referer,
      now: new Date("2027-01-05T00:00:00Z"),
    });

  it.each([
    ["", "https://www.google.com/", "utm_source=site&#38;utm_medium=analysis-search"],
    ["", null, "utm_source=site&#38;utm_medium=analysis&#38;"],
    ["utm_source=qa", null, "utm_source=qa&#38;utm_medium=analysis&#38;"],
    ["utm_source=%22%3E%3Cscript%3E", null, "utm_source=site&#38;"],
  ])("tags a page asked for with %j from %s", async (query, referer, tag) => {
    expect(await (await served(query, referer)).text()).toContain(tag);
  });

  it("serves a page no browser can show again from its own copy", async () => {
    const res = await served();
    expect.soft(res.headers.get("cache-control")).toBe("no-store");
    expect.soft(res.headers.get("etag")).toBeNull();
    expect.soft(res.headers.get("last-modified")).toBeNull();
  });

  it("serves nothing rather than a page whose markers it cannot read", async () => {
    const res = await livePage(new Response('<div data-until="x">$50.00'), { searchParams: new URLSearchParams(), referer: null, now: new Date() });
    expect.soft(res.status).toBe(503);
    expect.soft(await res.text()).not.toContain("$50.00");
  });
});

describe("the Worker on a stock page", () => {
  afterEach(() => vi.useRealTimers());

  const env = () => ({
    ASSETS: { fetch: vi.fn(async () => new Response(PAGE, { headers: { "content-type": "text/html; charset=utf-8", etag: '"v1"' } })) },
    SITE_METRICS: { writeDataPoint: vi.fn() },
  });

  it("asks for the file bare, expires it, tags the button, and writes one page row", async () => {
    vi.useFakeTimers({ now: new Date("2027-01-13T05:00:00Z") });
    const e = env();
    const res = await worker.fetch(
      new Request("https://twiceover.io/analysis/exmp?utm_source=qa", { headers: { "if-none-match": '"v1"', "if-modified-since": "Mon", referer: "https://www.bing.com/" } }),
      e,
    );
    const asked = e.ASSETS.fetch.mock.calls[0][0];
    expect.soft(asked.headers.get("if-none-match")).toBeNull();
    expect.soft(asked.headers.get("if-modified-since")).toBeNull();
    const body = await res.text();
    expect.soft(body).not.toContain("$50.00");
    expect.soft(body).toContain("utm_source=qa&#38;utm_medium=analysis-search");
    expect.soft(res.headers.get("cache-control")).toBe("no-store");
    expect.soft(res.headers.get("content-security-policy")).toContain("default-src 'none'");
    expect.soft(e.SITE_METRICS.writeDataPoint).toHaveBeenCalledTimes(1);
    expect.soft(e.SITE_METRICS.writeDataPoint.mock.calls[0][0].blobs).toEqual(["/analysis/exmp", "https://www.bing.com", "qa", "", "", ""]);
  });

  it("sends an upper-case address to the page's own", async () => {
    const res = await worker.fetch(new Request("https://twiceover.io/analysis/EXMP?utm_source=x"), env());
    expect.soft(res.status).toBe(301);
    expect.soft(res.headers.get("location")).toBe("https://twiceover.io/analysis/exmp?utm_source=x");
  });

  it("leaves every other page exactly as the asset store sent it", async () => {
    const e = env();
    const request = new Request("https://twiceover.io/pricing", { headers: { "if-none-match": '"v1"' } });
    const res = await worker.fetch(request, e);
    expect.soft(e.ASSETS.fetch.mock.calls[0][0]).toBe(request);
    expect.soft(res.headers.get("etag")).toBe('"v1"');
    expect.soft(await res.text()).toBe(PAGE);
  });
});

describe("the crossing into the app never carries a ticker as the campaign", () => {
  const q = (s) => new URLSearchParams(s);
  const forwarded = (query) => {
    const dest = new URL(buildAppRedirect(GO_DESTINATIONS["/go/try"], q(query), { forwardTicker: true, forwardCampaign: campaignMayCross(q(query)) }));
    return Object.fromEntries(dest.searchParams);
  };

  it.each([
    ["the page's button", "ticker=JPM&utm_source=site&utm_medium=analysis&utm_campaign=JPM&at=analysis", { ticker: "JPM", utm_source: "site", utm_medium: "analysis" }],
    ["the button after a search arrival", "ticker=JPM&utm_source=site&utm_medium=analysis-search&utm_campaign=JPM", { ticker: "JPM", utm_source: "site", utm_medium: "analysis-search" }],
    ["the app's copied link", "ticker=JPM&utm_source=share&utm_medium=app&utm_campaign=JPM", { ticker: "JPM", utm_source: "share", utm_medium: "app" }],
    ["any other link, which keeps its campaign", "ticker=JPM&utm_source=ph&utm_campaign=launch", { ticker: "JPM", utm_source: "ph", utm_campaign: "launch" }],
  ])("%s", (_name, query, out) => {
    expect(forwarded(query)).toEqual(out);
  });

  it("records the press with the ticker on the site's own row, and forwards without it", async () => {
    const e = { SITE_METRICS: { writeDataPoint: vi.fn() } };
    const res = await worker.fetch(
      new Request("https://twiceover.io/go/try?ticker=JPM&utm_source=site&utm_medium=analysis&utm_campaign=JPM&at=analysis", { headers: { "sec-fetch-site": "same-origin" } }),
      e,
    );
    expect.soft(e.SITE_METRICS.writeDataPoint.mock.calls[0][0].blobs).toEqual(["/go/try@analysis", "", "site", "analysis", "JPM", ""]);
    expect.soft(res.headers.get("location")).toBe("https://app.twiceover.io/?utm_source=site&utm_medium=analysis&ticker=JPM");
  });

  it("counts a press only from our own page, and only on /go/try", () => {
    expect.soft(pressPath("/go/try", q("at=analysis"), "cross-site")).toBe("/go/try");
    expect.soft(pressPath("/go/connect", q("at=analysis"), "same-origin")).toBe("/go/connect");
  });
});
