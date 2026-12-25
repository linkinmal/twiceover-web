/**
 * @vitest-environment jsdom
 *
 * The campaign tags the home page carries through the entry box (stock-analyst-platform#4715).
 */
import { describe, expect, it } from "vitest";
import { analysisHref } from "./book/record.mjs";
import { carryVisitorUtm, mountEntryUtm, readEntryUtm, tagConnectLinks } from "./entry-utm.js";

function form() {
  document.body.innerHTML = `<form id="entry-form" action="/go/try" method="get"><input name="ticker" type="text" /><button type="submit">Analyze</button></form>`;
  return document.getElementById("entry-form");
}

/** What the browser would serialize onto /go/try for this form, ticker typed as NVDA. */
function submitted(f) {
  f.elements.ticker.value = "NVDA";
  return [...new URLSearchParams(new FormData(f))].map(([k, v]) => `${k}=${v}`);
}

describe("entry form campaign tags", () => {
  it("carries all three tags beside the ticker when the visitor arrived tagged", () => {
    const f = form();
    expect(mountEntryUtm(f, "?utm_source=x&utm_medium=social&utm_campaign=test")).toBe(3);
    expect(submitted(f)).toEqual(["ticker=NVDA", "utm_source=x", "utm_medium=social", "utm_campaign=test"]);
  });

  it("adds nothing when untagged, so the request is exactly the ticker as today", () => {
    const f = form();
    expect(mountEntryUtm(f, "")).toBe(0);
    expect(submitted(f)).toEqual(["ticker=NVDA"]);
  });

  it("forwards only the three keys, dropping every other query key", () => {
    const f = form();
    mountEntryUtm(f, "?utm_source=x&utm_term=buy&gclid=abc&ticker=TSLA&ref=deadbeef");
    expect(submitted(f)).toEqual(["ticker=NVDA", "utm_source=x"]);
  });

  it("drops a value that fails the bound and keeps the ones that pass", () => {
    const f = form();
    const long = "a".repeat(65);
    mountEntryUtm(f, `?utm_source=${long}&utm_medium=${encodeURIComponent("so cial")}&utm_campaign=${encodeURIComponent("a\r\nb")}`);
    expect(submitted(f)).toEqual(["ticker=NVDA"]);
    expect(readEntryUtm("?utm_source=<script>&utm_medium=&utm_campaign=ok_1.2-3")).toEqual([["utm_campaign", "ok_1.2-3"]]);
    expect(readEntryUtm(`?utm_source=${"a".repeat(64)}`)).toEqual([["utm_source", "a".repeat(64)]]);
  });

  it("does nothing when the page has no entry form", () => {
    expect(mountEntryUtm(null, "?utm_source=x")).toBe(0);
  });
});

describe("the home page's Connect links campaign tags (#4746)", () => {
  const page = () => {
    document.body.innerHTML = `<a id="book" href="/go/connect?at=book">c</a><a id="band" href="/go/connect?at=band">c</a><a id="plain" href="/go/connect">c</a><a id="try" href="/go/try">a</a>`;
    return (id) => document.getElementById(id).getAttribute("href");
  };

  it("adds the bounded tags after `at` on the two marked links and no other", () => {
    const href = page();
    expect.soft(tagConnectLinks(document, "?utm_source=qa&utm_medium=walk&utm_campaign=home&gclid=x&at=box")).toBe(2);
    expect.soft(href("book")).toBe("/go/connect?at=book&utm_source=qa&utm_medium=walk&utm_campaign=home");
    expect.soft(href("band")).toBe("/go/connect?at=band&utm_source=qa&utm_medium=walk&utm_campaign=home");
    expect.soft(href("plain")).toBe("/go/connect");
    expect.soft(href("try")).toBe("/go/try");
  });

  it("leaves every link as written when the visitor arrived untagged or with values that fail the bound", () => {
    const href = page();
    expect.soft(tagConnectLinks(document, "?utm_source=<script>&utm_medium=a%20b")).toBe(0);
    expect.soft(tagConnectLinks(document, "")).toBe(0);
    expect.soft(href("book")).toBe("/go/connect?at=book");
  });
});

describe("/book keeps the visitor's own campaign tags (stock-analyst-platform#4707)", () => {
  // The page's ways into the app as it writes them (a row's analysis link, the any-stock link, a sign-in link
  // and the stock box), beside a room link and a link to another page of the site, which are not.
  const OWN = "utm_source=site&utm_medium=book&utm_campaign=record";
  const page = () => {
    document.body.innerHTML = `
      <a id="signin" href="/go/signin">Sign in</a>
      <a id="row" href="${analysisHref("NVDA")}">Analyze</a>
      <a id="any" href="/go/try?${OWN}&at=record">Any</a>
      <a id="room" href="https://discord.gg/abc">Room</a>
      <a id="pricing" href="/pricing">Pricing</a>
      <form id="entry-form" action="/go/try" method="get"><input name="ticker" type="text" />
        <input type="hidden" name="utm_source" value="site" /><input type="hidden" name="utm_medium" value="book" />
        <input type="hidden" name="utm_campaign" value="record" /><button type="submit" name="at" value="record">Analyze</button></form>`;
    return (id) => document.getElementById(id).getAttribute("href");
  };
  /** What pressing the box's button serializes, ticker typed as NVDA. */
  const box = () => {
    const f = document.getElementById("entry-form");
    f.elements.ticker.value = "NVDA";
    return new URLSearchParams(new FormData(f, f.querySelector("button"))).toString();
  };

  it("sends a tagged visitor's own tags on every way into the app, in place of the page's", () => {
    const href = page();
    expect.soft(carryVisitorUtm(document, "?utm_source=youtube&utm_medium=shorts&utm_campaign=yt-ai-1&gclid=x&at=box")).toBe(3);
    const theirs = "utm_source=youtube&utm_medium=shorts&utm_campaign=yt-ai-1";
    expect.soft(href("row")).toBe(`/go/try?ticker=NVDA&at=record&${theirs}`);
    expect.soft(href("any")).toBe(`/go/try?at=record&${theirs}`);
    expect.soft(href("signin")).toBe(`/go/signin?${theirs}`);
    expect.soft(box()).toBe(`ticker=NVDA&at=record&${theirs}`);
    expect.soft(href("room")).toBe("https://discord.gg/abc");
    expect.soft(href("pricing")).toBe("/pricing");
  });

  it("leaves the page as written for an untagged visitor, or one whose values all fail the bound", () => {
    for (const search of ["", "?gclid=x", `?utm_source=<script>&utm_medium=a%20b&utm_campaign=${"a".repeat(65)}`]) {
      const href = page();
      expect.soft(carryVisitorUtm(document, search)).toBe(0);
      expect.soft(href("row")).toBe(`/go/try?ticker=NVDA&${OWN}&at=record`);
      expect.soft(href("signin")).toBe("/go/signin");
      expect.soft(box()).toBe(`ticker=NVDA&${OWN}&at=record`);
    }
  });

  it("never mixes the page's tags with the visitor's: a tag they did not send, or that fails, is absent", () => {
    const href = page();
    carryVisitorUtm(document, "?utm_source=x&utm_campaign=a%26ticker%3DTSLA");
    expect.soft(href("row")).toBe("/go/try?ticker=NVDA&at=record&utm_source=x");
    expect.soft(box()).toBe("ticker=NVDA&at=record&utm_source=x");
  });

  it("carries them through /potato's link to the record, or /book would put its own on the next press (#4776)", () => {
    document.body.innerHTML = `<a id="rec" href="/book?utm_source=short-video&utm_medium=typed&utm_campaign=potato">r</a><a id="plain" href="/book">b</a>`;
    carryVisitorUtm(document, "?utm_source=instagram&utm_medium=profile&utm_campaign=bio");
    expect.soft(document.getElementById("rec").getAttribute("href")).toBe("/book?utm_source=instagram&utm_medium=profile&utm_campaign=bio");
    expect.soft(document.getElementById("plain").getAttribute("href")).toBe("/book");
  });
});
