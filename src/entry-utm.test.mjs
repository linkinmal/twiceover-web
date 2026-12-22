/**
 * @vitest-environment jsdom
 *
 * The campaign tags the home page carries through the entry box (stock-analyst-platform#4715).
 */
import { describe, expect, it } from "vitest";
import { mountEntryUtm, readEntryUtm, tagConnectLinks } from "./entry-utm.js";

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
