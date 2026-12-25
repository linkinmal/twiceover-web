import { describe, it, expect, vi, beforeEach } from "vitest";
import { readFileSync } from "node:fs";
import {
  readUtm,
  refererOrigin,
  isHtmlPageView,
  isStylesheetLoad,
  isCountedScriptLoad,
  stylesheetMetricPath,
  buildAppRedirect,
  readTicker,
  readSupportCategory,
  readSupportRef,
  GO_DESTINATIONS,
} from "./index.js";
import worker from "./index.js";
import * as entry from "./index.js";

const SELF = "https://twiceover.io";

// The Workers runtime reads every export of the entry module as a handler and will not start on a string or a
// number. No unit test or gate runs that runtime, so it is pinned here.
describe("the entry module", () => {
  it("exports functions and objects only", () => {
    for (const [name, value] of Object.entries(entry)) expect(["function", "object"], name).toContain(typeof value);
  });
});

describe("readUtm", () => {
  it("reads exactly the three UTM keys, defaulting missing ones to empty string", () => {
    const utm = readUtm(new URLSearchParams("utm_source=ph&utm_campaign=launch"));
    expect(utm).toEqual({ utm_source: "ph", utm_medium: "", utm_campaign: "launch" });
  });

  it("ignores any non-UTM query param", () => {
    const utm = readUtm(new URLSearchParams("utm_source=hn&foo=bar&email=a@b.com"));
    expect(utm).toEqual({ utm_source: "hn", utm_medium: "", utm_campaign: "" });
  });
});

describe("refererOrigin", () => {
  it("returns the origin only of an external referrer, never the path or query", () => {
    expect(refererOrigin("https://www.google.com/search?q=twiceover&x=y", SELF)).toBe(
      "https://www.google.com",
    );
  });

  it("drops a same-origin (internal) referrer to empty string", () => {
    expect(refererOrigin("https://twiceover.io/pricing", SELF)).toBe("");
  });

  it("returns empty string for an absent or malformed referrer", () => {
    expect(refererOrigin(null, SELF)).toBe("");
    expect(refererOrigin("", SELF)).toBe("");
    expect(refererOrigin("not a url", SELF)).toBe("");
  });
});

describe("isHtmlPageView", () => {
  const res = (status, contentType) =>
    new Response(null, { status, headers: contentType ? { "content-type": contentType } : {} });

  it("is true for a GET that resolved to a 200 HTML document", () => {
    expect(isHtmlPageView({ method: "GET" }, res(200, "text/html; charset=utf-8"))).toBe(true);
  });

  it("is false for a non-GET, a non-200, or a non-HTML response", () => {
    expect(isHtmlPageView({ method: "POST" }, res(200, "text/html"))).toBe(false);
    expect(isHtmlPageView({ method: "GET" }, res(404, "text/html"))).toBe(false);
    expect(isHtmlPageView({ method: "GET" }, res(200, "image/svg+xml"))).toBe(false);
    expect(isHtmlPageView({ method: "GET" }, res(200, null))).toBe(false);
  });
});

// stock-analyst-platform#4704, Security option B: a browser count beside the page count.
describe("isStylesheetLoad", () => {
  const res = (status, contentType) =>
    new Response(null, { status, headers: contentType ? { "content-type": contentType } : {} });
  const css = "/_astro/cookies.DNSRbHxL.css";

  it("is true for a GET answered 200 with CSS for a bundled /_astro/ stylesheet", () => {
    expect(isStylesheetLoad({ method: "GET" }, res(200, "text/css"), css)).toBe(true);
    expect(isStylesheetLoad({ method: "GET" }, res(200, "text/css"), "/_astro/_rest_.CJSkwSwB.css")).toBe(true);
  });

  it("is false for a revalidation (304), a 404, a HEAD, or a non-CSS response", () => {
    expect(isStylesheetLoad({ method: "GET" }, res(304, null), css)).toBe(false);
    expect(isStylesheetLoad({ method: "GET" }, res(404, "text/html"), css)).toBe(false);
    expect(isStylesheetLoad({ method: "HEAD" }, res(200, "text/css"), css)).toBe(false);
    expect(isStylesheetLoad({ method: "GET" }, res(200, "text/html"), css)).toBe(false);
  });

  it("is false for CSS outside /_astro/, a nested path, and other /_astro/ files", () => {
    expect(isStylesheetLoad({ method: "GET" }, res(200, "text/css"), "/styles/site.css")).toBe(false);
    expect(isStylesheetLoad({ method: "GET" }, res(200, "text/css"), "/_astro/x/y.css")).toBe(false);
    expect(isStylesheetLoad({ method: "GET" }, res(200, "text/css"), "/_astro/symbol-index.DH7GWYA7.js")).toBe(false);
  });
});

describe("stylesheetMetricPath", () => {
  it("drops Astro's 8-character content hash so one bundle keeps one path across builds", () => {
    expect(stylesheetMetricPath("/_astro/cookies.DNSRbHxL.css")).toBe("/_astro/cookies.css");
    expect(stylesheetMetricPath("/_astro/_rest_.CJSkwSwB.css")).toBe("/_astro/_rest_.css");
    expect(stylesheetMetricPath("/_astro/how-our-analysis-works.9D5k81z6.css")).toBe(
      "/_astro/how-our-analysis-works.css",
    );
    expect(stylesheetMetricPath("/_astro/how-our-analysis-works.DKrNw-qj.css")).toBe(
      "/_astro/how-our-analysis-works.css",
    );
  });

  it("keeps a path that has no hash of that shape as it is", () => {
    expect(stylesheetMetricPath("/_astro/plain.css")).toBe("/_astro/plain.css");
  });
});

describe("fetch — stylesheet loads (browser count, #4704)", () => {
  function fakeEnv(response) {
    return {
      SITE_METRICS: { writeDataPoint: vi.fn() },
      ASSETS: { fetch: vi.fn().mockResolvedValue(response) },
    };
  }
  const cssResponse = (status = 200) =>
    new Response(status === 200 ? "body{}" : null, {
      status,
      headers: status === 200 ? { "content-type": "text/css" } : {},
    });

  beforeEach(() => vi.clearAllMocks());

  it("records the six fields with the hash-free path, empty UTM and origin-only referrer", async () => {
    const env = fakeEnv(cssResponse());
    const request = new Request(
      "https://twiceover.io/_astro/cookies.DNSRbHxL.css?utm_source=ph&utm_medium=x&utm_campaign=y",
      { headers: { referer: "https://twiceover.io/pricing?utm_source=ph" } },
    );
    request.cf = { country: "US" };
    const response = await worker.fetch(request, env);

    expect(response.status).toBe(200);
    expect(await response.text()).toBe("body{}");
    expect(env.SITE_METRICS.writeDataPoint).toHaveBeenCalledTimes(1);
    // The stylesheet's own query is never read: UTM stays empty even when one is present.
    expect(env.SITE_METRICS.writeDataPoint).toHaveBeenCalledWith({
      blobs: ["/_astro/cookies.css", "", "", "", "", "US"],
      indexes: ["/_astro/cookies.css"],
    });
  });

  it("keeps an external referrer to its origin only", async () => {
    const env = fakeEnv(cssResponse());
    const request = new Request("https://twiceover.io/_astro/_rest_.CJSkwSwB.css", {
      headers: { referer: "https://example.com/some/page?q=1" },
    });
    await worker.fetch(request, env);
    expect(env.SITE_METRICS.writeDataPoint.mock.calls[0][0].blobs).toEqual([
      "/_astro/_rest_.css",
      "https://example.com",
      "",
      "",
      "",
      "",
    ]);
  });

  it("records nothing on a 304 revalidation or a 404", async () => {
    for (const status of [304, 404]) {
      const env = fakeEnv(cssResponse(status));
      const response = await worker.fetch(new Request("https://twiceover.io/_astro/cookies.DNSRbHxL.css"), env);
      expect(response.status).toBe(status);
      expect(env.SITE_METRICS.writeDataPoint).not.toHaveBeenCalled();
    }
  });

  it("records nothing for other assets (script, font, image)", async () => {
    for (const [path, type] of [
      ["/_astro/symbol-index.DH7GWYA7.js", "text/javascript"],
      ["/fonts/archivo.woff2", "font/woff2"],
      ["/favicon.svg", "image/svg+xml"],
    ]) {
      const env = fakeEnv(new Response("x", { status: 200, headers: { "content-type": type } }));
      await worker.fetch(new Request(`https://twiceover.io${path}`), env);
      expect(env.SITE_METRICS.writeDataPoint).not.toHaveBeenCalled();
    }
  });

  it("returns the stylesheet unchanged, with the CSP, even when the metrics write throws", async () => {
    const env = fakeEnv(cssResponse());
    env.SITE_METRICS.writeDataPoint.mockImplementation(() => {
      throw new Error("AE quota exceeded");
    });
    const response = await worker.fetch(new Request("https://twiceover.io/_astro/cookies.DNSRbHxL.css"), env);
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("text/css");
    expect(response.headers.get("content-security-policy")).toBeTruthy();
    expect(await response.text()).toBe("body{}");
  });

  it("still records an HTML page as a page view and not as a stylesheet load", async () => {
    const env = fakeEnv(new Response("<p>hi</p>", { status: 200, headers: { "content-type": "text/html" } }));
    await worker.fetch(new Request("https://twiceover.io/pricing"), env);
    expect(env.SITE_METRICS.writeDataPoint).toHaveBeenCalledTimes(1);
    expect(env.SITE_METRICS.writeDataPoint.mock.calls[0][0].blobs[0]).toBe("/pricing");
  });
});

// The search box's data file (its first open, #4725) and the script of the past-breakevens tool page, which is
// what tells a browser from a crawler there (#4764).
describe.each(["/js/blog-search-index.js", "/js/blog-past-breakevens.js"])("fetch — a counted script file, %s", (PATH) => {
  const FILE = `${SELF}${PATH}`;
  const js = (status = 200, type = "text/javascript; charset=utf-8") =>
    new Response(status === 200 ? "export default {};" : null, { status, headers: status === 200 ? { "content-type": type } : {} });
  async function load(url, response, init) {
    const env = { SITE_METRICS: { writeDataPoint: vi.fn() }, ASSETS: { fetch: vi.fn().mockResolvedValue(response) } };
    const request = new Request(url, init);
    request.cf = { country: "US" };
    const served = await worker.fetch(request, env);
    return { served, writes: env.SITE_METRICS.writeDataPoint.mock.calls, env };
  }

  it("records one row: the literal path, no UTM and no referrer from our own page", async () => {
    const { served, writes } = await load(`${FILE}?q=secret&utm_source=x`, js(), { headers: { referer: `${SELF}/blog/a-post?q=secret` } });
    expect(await served.text()).toBe("export default {};");
    expect(served.headers.get("content-security-policy")).toBeTruthy();
    expect(writes).toEqual([[{ blobs: [PATH, "", "", "", "", "US"], indexes: [PATH] }]]);
  });

  it("keeps another site's referrer as its origin only", async () => {
    const { writes } = await load(FILE, js(), { headers: { referer: "https://example.com/a/page?q=secret" } });
    expect(writes[0][0].blobs).toEqual([PATH, "https://example.com", "", "", "", "US"]);
  });

  it.each([
    ["a 304", FILE, js(304)],
    ["a 404", FILE, js(404)],
    ["a HEAD", FILE, js(), { method: "HEAD" }],
    ["a POST", FILE, js(), { method: "POST" }],
    ["the search bundle", `${SELF}/js/blog-search.js`, js()],
    ["another tool's script", `${SELF}/js/blog-option-payoff-calculator.js`, js()],
    ["a longer path", `${FILE}.map`, js()],
  ])("records nothing for %s", async (_, url, response, init) => {
    expect((await load(url, response, init)).writes).toEqual([]);
  });

  it("is not a load when the answer is not JavaScript", () => {
    expect(isCountedScriptLoad(new Request(FILE), js(200, "text/html"), PATH)).toBe(false);
  });

  it("serves the file when the metrics write throws", async () => {
    const env = { SITE_METRICS: { writeDataPoint: vi.fn(() => { throw new Error("quota"); }) }, ASSETS: { fetch: vi.fn().mockResolvedValue(js()) } };
    expect((await worker.fetch(new Request(FILE), env)).status).toBe(200);
  });
});

describe("buildAppRedirect", () => {
  const base = "https://app.twiceover.io/";

  // The three UTM keys are the baseline every /go/* route forwards. Two more keys join
  // them below (stock-analyst-platform#3237) — bounded, and only when in-set; every param
  // outside that named set is still dropped, which is what this pins.
  it("forwards only the named keys, dropping every other incoming param", () => {
    const url = buildAppRedirect(
      base,
      new URLSearchParams("utm_source=ph&utm_medium=social&utm_campaign=launch&foo=SECRET&token=abc"),
    );
    const out = new URL(url);
    expect(out.origin + out.pathname).toBe("https://app.twiceover.io/");
    expect(out.searchParams.get("utm_source")).toBe("ph");
    expect(out.searchParams.get("utm_medium")).toBe("social");
    expect(out.searchParams.get("utm_campaign")).toBe("launch");
    expect(out.searchParams.has("foo")).toBe(false);
    expect(out.searchParams.has("token")).toBe(false);
    expect([...out.searchParams.keys()].sort()).toEqual(["utm_campaign", "utm_medium", "utm_source"]);
  });

  it("omits UTM keys that are absent (no empty-value params)", () => {
    const url = buildAppRedirect(base, new URLSearchParams("utm_source=hn"));
    const out = new URL(url);
    expect([...out.searchParams.keys()]).toEqual(["utm_source"]);
  });

  it("adds no query string at all when the incoming request carries none", () => {
    expect(buildAppRedirect(base, new URLSearchParams(""))).toBe("https://app.twiceover.io/");
  });
});

// /go/* dispatch (#1754, site-app-seam.md §3) — the fetch handler itself, not just the
// pure helpers above: each route is a same-origin redirect to the identical app entry
// point, logging a click with the six-field metric contract before it 302s.
describe("fetch — /go/* routes", () => {
  function fakeEnv() {
    return { SITE_METRICS: { writeDataPoint: vi.fn() }, ASSETS: { fetch: vi.fn() } };
  }

  beforeEach(() => vi.clearAllMocks());

  // Derived from GO_DESTINATIONS, not hand-listed. A literal list covers only the routes someone
  // thought to type, and stock-analyst-platform#3266 is the change that proved that: `/contact`
  // joined the map and neither of these suites would have noticed. Deriving also means the
  // destination each route is checked against is the map's own, so this no longer assumes every
  // route lands on the app root — `/contact` does not.
  it.each(Object.entries(GO_DESTINATIONS))(
    "redirects %s to its declared destination, forwarding UTM and dropping every unnamed param",
    async (path, destination) => {
      const env = fakeEnv();
      const request = new Request(
        `https://twiceover.io${path}?utm_source=ph&utm_campaign=launch&foo=SECRET`,
      );
      const response = await worker.fetch(request, env);

      const expected = new URL(destination);
      expect(response.status).toBe(302);
      const location = new URL(response.headers.get("location"));
      expect(location.origin + location.pathname).toBe(expected.origin + expected.pathname);
      expect(location.hash).toBe(expected.hash);
      expect(location.searchParams.get("utm_source")).toBe("ph");
      expect(location.searchParams.get("utm_campaign")).toBe("launch");
      expect(location.searchParams.has("foo")).toBe(false);
      // The redirect must SHADOW the asset pipeline, never race it. This is what makes deleting
      // `src/pages/contact.astro` mandatory rather than tidy: the Worker matches ahead of
      // `env.ASSETS.fetch`, so a surviving page file would build, be advertised in the sitemap,
      // and never be served — a URL we submit to search engines and then 302 away from.
      expect(env.ASSETS.fetch).not.toHaveBeenCalled();
    },
  );

  // The producing end of #3237's forwarding: the real dispatch path, not just the pure helper.
  // #3237 shipped this unconditionally BEFORE `/contact` existed, so the forwarding would not be
  // code nothing calls; stock-analyst-platform#3266 supplies the route it was built for, and this
  // is where that lands — a map entry, with no second change to the forwarder, exactly as
  // ADR 0870 Decision 4 predicted.
  it.each(Object.keys(GO_DESTINATIONS))(
    "forwards the support form's bounded category/ref through %s, and drops them out of set",
    async (path) => {
      const env = fakeEnv();
      const good = await worker.fetch(
        new Request(`https://twiceover.io${path}?category=feedback&ref=0a1b2c3d`),
        env,
      );
      const forwarded = new URL(good.headers.get("location"));
      expect(forwarded.searchParams.get("category")).toBe("feedback");
      expect(forwarded.searchParams.get("ref")).toBe("0a1b2c3d");

      const bad = await worker.fetch(
        new Request(`https://twiceover.io${path}?category=sales&ref=NOTAREF`),
        env,
      );
      const dropped = new URL(bad.headers.get("location"));
      expect(dropped.searchParams.has("category")).toBe(false);
      expect(dropped.searchParams.has("ref")).toBe(false);
    },
  );

  it("logs a click with the six-field contract, keyed to the route's own path", async () => {
    const env = fakeEnv();
    const request = new Request("https://twiceover.io/go/connect?utm_source=ph", {
      headers: { referer: "https://www.google.com/search?q=x" },
    });
    await worker.fetch(request, env);

    expect(env.SITE_METRICS.writeDataPoint).toHaveBeenCalledWith({
      blobs: ["/go/connect", "https://www.google.com", "ph", "", "", ""],
      indexes: ["/go/connect"],
    });
  });

  it("still 302s even when the metrics write throws", async () => {
    const env = fakeEnv();
    env.SITE_METRICS.writeDataPoint.mockImplementation(() => {
      throw new Error("AE quota exceeded");
    });
    const response = await worker.fetch(new Request("https://twiceover.io/go/signin"), env);

    expect(response.status).toBe(302);
    // #2520: /go/signin's destination is the auth screen, not the app root.
    expect(response.headers.get("location")).toBe("https://app.twiceover.io/#signin");
  });

  /* stock-analyst-platform#2514, site-app-seam.md §3 row 4 (v1.1 correction). The Core
     card's "Start 14-day trial" CTA carries its plan intent to the app, and BOTH halves
     of how it does that are silent-failure seams the doc had to correct twice:
       - the carrier is `intent`, not `plan` — the app's `plan` field is a pre-ADR-0404
         dead branch that reaches nothing;
       - it must ride INSIDE the hash fragment. `authHashRoute.ts` parses by splitting the
         hash on "?" and reading THAT substring; a real query param is never read.
     Either mistake still returns a 302 to the right origin, which is why status- and
     origin-level assertions cannot catch it — this asserts the hash itself. */
  // Premium's card gained its own route (stock-analyst-platform#3829, ADR 0912 Amendment 1): the
  // build reference's `/go/plan?tier=premium` would have 302'd to the CORE intent, because the
  // forwarder drops every unnamed query param and the intent is baked into each literal. One route
  // per plan is what keeps the intent a hardcoded literal (consult 0739) rather than request input.
  it.each([
    ["/go/plan", "core"],
    ["/go/plan-premium", "premium"],
  ])("carries %s's plan intent (%s) inside the hash fragment, where the app's parser reads it", async (path, plan) => {
    const env = fakeEnv();
    const response = await worker.fetch(
      new Request(`https://twiceover.io${path}?utm_source=ph&foo=SECRET`),
      env,
    );

    expect(response.status).toBe(302);
    const location = new URL(response.headers.get("location"));
    // The intent lives in the hash — not in searchParams, where it would be dropped on the floor.
    expect(location.hash).toBe(`#signin?intent=${plan}`);
    expect(location.searchParams.has("intent")).toBe(false);
    // UTM still rides the query string, unchanged by the hash carrier sitting beside it.
    expect(location.searchParams.get("utm_source")).toBe("ph");
    expect(location.searchParams.has("foo")).toBe(false);
    // The app's own parser is the authority on that string — mirror its split here so a
    // future edit to the destination that breaks parsing fails this test, not production.
    const [routeName, query = ""] = location.hash.replace(/^#/, "").split("?");
    expect(routeName).toBe("signin");
    expect(new URLSearchParams(query).get("intent")).toBe(plan);
  });

  it("does not forward a ticker on /go/plan — only /go/try opts in", async () => {
    const env = fakeEnv();
    const response = await worker.fetch(
      new Request("https://twiceover.io/go/plan?ticker=NVDA"),
      env,
    );

    const location = new URL(response.headers.get("location"));
    expect(location.searchParams.has("ticker")).toBe(false);
    expect(location.hash).toBe("#signin?intent=core");
  });

  it("never redirects an unrecognized /go/* path — falls through to the static asset (404)", async () => {
    const env = fakeEnv();
    env.ASSETS.fetch.mockResolvedValue(new Response("not found", { status: 404 }));
    const response = await worker.fetch(new Request("https://twiceover.io/go/nope"), env);

    expect(response.status).toBe(404);
    expect(env.SITE_METRICS.writeDataPoint).not.toHaveBeenCalled();
  });
});

/* ── Live ticker handoff (#2520, consult 0739) ────────────────────────────
   The entry-box's real GET submit carries `ticker` to /go/try. Two invariants
   Security's close pins: the value is bounded to /^[A-Z]{1,6}$/ BEFORE it
   leaves this Worker, and it is written with URLSearchParams.set() — never
   concatenated into the Location header (the CRLF-injection seam). */

// stock-analyst-platform#4746: the home page's presses are counted by control.
describe("fetch — a home-page press is recorded by its control", () => {
  const press = async (url, headers = {}) => {
    const writeDataPoint = vi.fn();
    const env = { SITE_METRICS: { writeDataPoint }, ASSETS: { fetch: vi.fn() } };
    const response = await worker.fetch(new Request(`${SELF}${url}`, { headers }), env);
    return { path: writeDataPoint.mock.calls[0][0].blobs[0], location: response.headers.get("location"), writeDataPoint };
  };
  const ours = { "sec-fetch-site": "same-origin" };

  it.each([
    ["/go/try?ticker=NVDA&at=box", "/go/try@box", "https://app.twiceover.io/?ticker=NVDA"],
    ["/go/try?ticker=NVDA&utm_campaign=c&at=record", "/go/try@record", "https://app.twiceover.io/?utm_campaign=c&ticker=NVDA"],
    ["/go/connect?at=book", "/go/connect@book", "https://app.twiceover.io/#connection"],
    ["/go/connect?at=band&utm_source=x", "/go/connect@band", "https://app.twiceover.io/?utm_source=x#connection"],
  ])("marks %s sent from our own page, and never forwards `at`", async (url, path, location) => {
    const r = await press(url, ours);
    expect.soft(r.path).toBe(path);
    expect.soft(r.location).toBe(location);
    expect.soft(r.writeDataPoint.mock.calls[0][0].indexes).toEqual([path]);
  });

  it.each([
    ["no Sec-Fetch-Site header", "/go/connect?at=book", {}, "/go/connect"],
    ["a cross-site follow", "/go/connect?at=book", { "sec-fetch-site": "cross-site" }, "/go/connect"],
    ["a typed or bookmarked address", "/go/try?ticker=NVDA&at=box", { "sec-fetch-site": "none" }, "/go/try"],
    ["an unknown value", "/go/connect?at=hero", ours, "/go/connect"],
    ["another route's value", "/go/connect?at=box", ours, "/go/connect"],
    ["a route with no controls", "/go/signin?at=book", ours, "/go/signin"],
    ["/contact", "/contact?at=box", ours, "/contact"],
    ["no `at` at all", "/go/try?ticker=NVDA", ours, "/go/try"],
  ])("records the route alone on %s", async (_case, url, headers, path) => {
    const r = await press(url, headers);
    expect.soft(r.path).toBe(path);
    expect.soft(r.location).not.toContain("at=");
  });
});

describe("readTicker", () => {
  it("normalizes a typed symbol the way the app does — trimmed and upper-cased", () => {
    expect(readTicker(new URLSearchParams("ticker=nvda"))).toBe("NVDA");
    expect(readTicker(new URLSearchParams("ticker=%20aapl%20"))).toBe("AAPL");
    expect(readTicker(new URLSearchParams("ticker=BRK"))).toBe("BRK");
  });

  it("accepts the full bounded range and nothing past it", () => {
    expect(readTicker(new URLSearchParams("ticker=F"))).toBe("F");
    expect(readTicker(new URLSearchParams("ticker=ABCDEF"))).toBe("ABCDEF");
    expect(readTicker(new URLSearchParams("ticker=ABCDEFG"))).toBeNull();
  });

  it("rejects anything that is not a plain alphabetic symbol", () => {
    for (const bad of ["NVDA1", "NV DA", "NV.DA", "BRK-B", "", "   ", "<script>", "%00"]) {
      expect(readTicker(new URLSearchParams(`ticker=${encodeURIComponent(bad)}`))).toBeNull();
    }
  });

  it("returns null when the param is absent entirely", () => {
    expect(readTicker(new URLSearchParams("utm_source=ph"))).toBeNull();
  });

  it("rejects a CRLF payload rather than normalizing it into something forwardable", () => {
    const crlf = "NVDA\r\nLocation: https://evil.example";
    expect(readTicker(new URLSearchParams(`ticker=${encodeURIComponent(crlf)}`))).toBeNull();
  });
});

describe("buildAppRedirect — ticker forwarding", () => {
  const base = "https://app.twiceover.io/";

  it("forwards a valid ticker only when the caller opts in, alongside UTM", () => {
    const url = new URL(
      buildAppRedirect(base, new URLSearchParams("ticker=nvda&utm_source=ph"), {
        forwardTicker: true,
      }),
    );
    expect(url.searchParams.get("ticker")).toBe("NVDA");
    expect(url.searchParams.get("utm_source")).toBe("ph");
  });

  it("does not forward the ticker by default — the other /go/* routes are unchanged", () => {
    const url = new URL(buildAppRedirect(base, new URLSearchParams("ticker=NVDA")));
    expect(url.searchParams.has("ticker")).toBe(false);
  });

  it("drops an out-of-pattern value instead of forwarding it", () => {
    const url = new URL(
      buildAppRedirect(base, new URLSearchParams("ticker=NOT_A_TICKER"), { forwardTicker: true }),
    );
    expect(url.searchParams.has("ticker")).toBe(false);
  });

  it("cannot be made to emit a Location carrying a raw CR or LF", () => {
    const url = buildAppRedirect(
      base,
      new URLSearchParams(`ticker=${encodeURIComponent("A\r\nX: y")}`),
      { forwardTicker: true },
    );
    expect(url).not.toMatch(/[\r\n]/);
    expect(url).toBe("https://app.twiceover.io/");
  });
});

/* ── The /contact deep-link params (stock-analyst-platform#3237) ──────────
   ADR 0859 makes twiceover.io/contact a redirect into the app-hosted support
   form, and support-request-form.md §6 gives that form two deep-link params:
   `category` (a closed five-member set) and `ref` (an 8-hex read reference).
   buildAppRedirect() dropped both, so every deep link arrived stripped — a
   working page with an empty field, which nothing fails on.

   Bounded then written with URLSearchParams.set(), the same two-step consult
   0739 pinned for the ticker. Unlike the ticker these are NOT opt-in: with no
   /contact route in GO_DESTINATIONS yet, an opt-in flag would have no truthy
   caller, so the forwarding would be a declaration nothing produces. Both
   sets are closed, so forwarding them on every /go/* route is inert where the
   destination has no use for them. */

describe("readSupportCategory", () => {
  it("accepts each member of the closed set support-request-form.md §6 names", () => {
    for (const ok of ["billing", "broker", "read", "feedback", "other"]) {
      expect(readSupportCategory(new URLSearchParams(`category=${ok}`))).toBe(ok);
    }
  });

  it("drops anything outside the set rather than passing it through", () => {
    for (const bad of ["Feedback", "FEEDBACK", " feedback", "feedback ", "sales", "", "<script>", "%00"]) {
      expect(readSupportCategory(new URLSearchParams(`category=${encodeURIComponent(bad)}`))).toBeNull();
    }
  });

  it("returns null when the param is absent entirely", () => {
    expect(readSupportCategory(new URLSearchParams("utm_source=ph"))).toBeNull();
  });

  it("rejects a CRLF payload rather than passing it toward the Location header", () => {
    const crlf = "feedback\r\nLocation: https://evil.example";
    expect(readSupportCategory(new URLSearchParams(`category=${encodeURIComponent(crlf)}`))).toBeNull();
  });
});

describe("readSupportRef", () => {
  it("accepts exactly the 8-lowercase-hex shape the form's Read reference takes", () => {
    expect(readSupportRef(new URLSearchParams("ref=0a1b2c3d"))).toBe("0a1b2c3d");
    expect(readSupportRef(new URLSearchParams("ref=00000000"))).toBe("00000000");
    expect(readSupportRef(new URLSearchParams("ref=ffffffff"))).toBe("ffffffff");
  });

  it("drops anything off that shape — wrong length, wrong case, wrong alphabet", () => {
    for (const bad of ["0a1b2c3", "0a1b2c3de", "0A1B2C3D", "0a1b-2c3d", "zzzzzzzz", "", "  0a1b2c3d"]) {
      expect(readSupportRef(new URLSearchParams(`ref=${encodeURIComponent(bad)}`))).toBeNull();
    }
  });

  it("returns null when the param is absent entirely", () => {
    expect(readSupportRef(new URLSearchParams("utm_source=ph"))).toBeNull();
  });

  it("rejects a CRLF payload rather than passing it toward the Location header", () => {
    const crlf = "0a1b2c3d\r\nLocation: https://evil.example";
    expect(readSupportRef(new URLSearchParams(`ref=${encodeURIComponent(crlf)}`))).toBeNull();
  });
});

describe("buildAppRedirect — /contact deep-link forwarding", () => {
  const base = "https://app.twiceover.io/";

  it("forwards both params alongside UTM, with no opt-in needed", () => {
    const url = new URL(
      buildAppRedirect(base, new URLSearchParams("category=feedback&ref=0a1b2c3d&utm_source=ph")),
    );
    expect(url.searchParams.get("category")).toBe("feedback");
    expect(url.searchParams.get("ref")).toBe("0a1b2c3d");
    expect(url.searchParams.get("utm_source")).toBe("ph");
  });

  it("forwards each independently — one present, the other absent", () => {
    const catOnly = new URL(buildAppRedirect(base, new URLSearchParams("category=billing")));
    expect([...catOnly.searchParams.keys()]).toEqual(["category"]);

    const refOnly = new URL(buildAppRedirect(base, new URLSearchParams("ref=0a1b2c3d")));
    expect([...refOnly.searchParams.keys()]).toEqual(["ref"]);
  });

  it("drops an out-of-set value instead of forwarding it", () => {
    const url = new URL(
      buildAppRedirect(base, new URLSearchParams("category=sales&ref=NOTAREF&utm_source=ph")),
    );
    expect(url.searchParams.has("category")).toBe(false);
    expect(url.searchParams.has("ref")).toBe(false);
    expect(url.searchParams.get("utm_source")).toBe("ph");
  });

  // URLSearchParams.get() returns the FIRST value, and dest.searchParams.set() writes a single
  // one — so a duplicated key cannot smuggle a second, unbounded value past the reader.
  it("takes the first value of a duplicated key and emits exactly one of it", () => {
    const url = new URL(
      buildAppRedirect(base, new URLSearchParams("category=feedback&category=sales&ref=0a1b2c3d&ref=zzzzzzzz")),
    );
    expect(url.searchParams.getAll("category")).toEqual(["feedback"]);
    expect(url.searchParams.getAll("ref")).toEqual(["0a1b2c3d"]);
  });

  // The reverse order: an out-of-set value FIRST drops the key entirely rather than falling
  // through to the valid duplicate behind it.
  it("drops the key when the first value is out of set, ignoring a valid duplicate behind it", () => {
    const url = new URL(
      buildAppRedirect(base, new URLSearchParams("category=sales&category=feedback")),
    );
    expect(url.searchParams.has("category")).toBe(false);
  });

  it("cannot be made to emit a Location carrying a raw CR or LF through either param", () => {
    const payload = encodeURIComponent("feedback\r\nX: y");
    const url = buildAppRedirect(base, new URLSearchParams(`category=${payload}&ref=${payload}`));
    expect(url).not.toMatch(/[\r\n]/);
    expect(url).toBe("https://app.twiceover.io/");
  });
});

describe("fetch — /go/try ticker handoff", () => {
  function fakeEnv() {
    return { SITE_METRICS: { writeDataPoint: vi.fn() }, ASSETS: { fetch: vi.fn() } };
  }

  beforeEach(() => vi.clearAllMocks());

  it("carries the typed ticker to the app, normalized", async () => {
    const env = fakeEnv();
    const response = await worker.fetch(
      new Request("https://twiceover.io/go/try?ticker=nvda&utm_source=ph"),
      env,
    );

    expect(response.status).toBe(302);
    const location = new URL(response.headers.get("location"));
    expect(location.origin + location.pathname).toBe("https://app.twiceover.io/");
    expect(location.searchParams.get("ticker")).toBe("NVDA");
    expect(location.searchParams.get("utm_source")).toBe("ph");
  });

  it.each(["/go/connect", "/go/signin"])(
    "does not carry a ticker on %s — only /go/try forwards it",
    async (path) => {
      const env = fakeEnv();
      const response = await worker.fetch(new Request(`https://twiceover.io${path}?ticker=NVDA`), env);

      expect(new URL(response.headers.get("location")).searchParams.has("ticker")).toBe(false);
    },
  );

  it("drops an invalid ticker and still redirects cleanly", async () => {
    const env = fakeEnv();
    const response = await worker.fetch(
      new Request("https://twiceover.io/go/try?ticker=%3Cscript%3E"),
      env,
    );

    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe("https://app.twiceover.io/");
  });

  it("never writes the typed ticker into site metrics (consult 0739 / 0163 trip-wire)", async () => {
    const env = fakeEnv();
    await worker.fetch(new Request("https://twiceover.io/go/try?ticker=NVDA&utm_source=ph"), env);

    const call = env.SITE_METRICS.writeDataPoint.mock.calls[0][0];
    expect(JSON.stringify(call)).not.toContain("NVDA");
    expect(call.blobs).toEqual(["/go/try", "", "ph", "", "", ""]);
  });
});

/* ── Per-route destinations (#2520, founder-directed) ─────────────────────
   /go/signin opens the app's auth screen directly rather than dropping the visitor on
   the app root to find it — `#signin` is an established deep-link target in the app
   (`PlansSurface.tsx` already uses `#signin?intent=`). Destinations stay HARDCODED per
   route, never derived from request input: consult 0739's trip-wire fires if a /go/*
   destination ever becomes dynamic or attacker-influenceable. */

describe("fetch — per-route app destinations", () => {
  function fakeEnv() {
    return { SITE_METRICS: { writeDataPoint: vi.fn() }, ASSETS: { fetch: vi.fn() } };
  }

  beforeEach(() => vi.clearAllMocks());

  it("sends /go/signin straight to the app's auth screen", async () => {
    const env = fakeEnv();
    const response = await worker.fetch(new Request("https://twiceover.io/go/signin"), env);

    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe("https://app.twiceover.io/#signin");
  });

  it("keeps the fragment after the query string when UTM rides along", async () => {
    const env = fakeEnv();
    const response = await worker.fetch(
      new Request("https://twiceover.io/go/signin?utm_source=ph"),
      env,
    );

    const location = response.headers.get("location");
    expect(location).toBe("https://app.twiceover.io/?utm_source=ph#signin");
    const url = new URL(location);
    expect(url.hash).toBe("#signin");
    expect(url.searchParams.get("utm_source")).toBe("ph");
  });

  // ADR 0870 Decision 4 (stock-analyst-platform#3266) — a PATH, and deliberately no hash.
  // `/go/plan` above bakes `#signin?intent=core` into its literal and had to be corrected twice
  // for it; 0870's whole point is that the site stops knowing the app's hash grammar. The app's
  // own Worker turns this path into `/?<query>#contact` on its own origin.
  it("sends /contact to the app's own /contact path, with no hash of its own", async () => {
    const env = fakeEnv();
    const response = await worker.fetch(new Request("https://twiceover.io/contact"), env);

    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe("https://app.twiceover.io/contact");
  });

  // The failure this guards is SILENT: a baked `#contact` still returns a correct-looking 302 to
  // the right origin, but puts `category`/`ref` behind the fragment, where the app's
  // `location.search` parse (0870 Decision 2) never looks — so every feedback submission would
  // arrive uncategorised with nothing failing. Asserted on the emitted Location, because that is
  // the artifact, not on the map literal.
  it("keeps category and ref on the QUERY, never behind a fragment", async () => {
    const env = fakeEnv();
    const response = await worker.fetch(
      new Request("https://twiceover.io/contact?category=feedback&ref=0a1b2c3d&utm_source=ph"),
      env,
    );

    const location = new URL(response.headers.get("location"));
    expect(location.hash).toBe("");
    expect(location.pathname).toBe("/contact");
    expect(location.searchParams.get("category")).toBe("feedback");
    expect(location.searchParams.get("ref")).toBe("0a1b2c3d");
    expect(location.searchParams.get("utm_source")).toBe("ph");
  });

  // The pre-Gate-B demand metric on /contact survives the cutover (#3282): the branch writes the
  // site metric BEFORE the 302, keyed to the route's own path, so the row keeps arriving — what
  // changes is its event class (HTML page view -> MQ2 CTA click), which is #3282's to interpret.
  it("still records /contact in site metrics, keyed to its own path", async () => {
    const env = fakeEnv();
    await worker.fetch(new Request("https://twiceover.io/contact"), env);

    expect(env.SITE_METRICS.writeDataPoint).toHaveBeenCalledTimes(1);
    const [point] = env.SITE_METRICS.writeDataPoint.mock.calls[0];
    expect(point.blobs[0]).toBe("/contact");
  });

  it("leaves /go/try on the app root (unchanged)", async () => {
    const env = fakeEnv();
    const response = await worker.fetch(new Request("https://twiceover.io/go/try"), env);

    expect(response.headers.get("location")).toBe("https://app.twiceover.io/");
  });

  // stock-analyst-platform#2541, ADR 0742 — /go/connect now deep-links the connector instead of
  // dropping the visitor on the app root. The app's own three-rung gate decides what they actually
  // see there (entitled -> the connector; Free -> the plans sheet; signed out -> sign-in carrying
  // intent=core&dest=connection), which is why the site can point straight at it.
  it("deep-links /go/connect to the app's connection route (ADR 0742)", async () => {
    const env = fakeEnv();
    const response = await worker.fetch(new Request("https://twiceover.io/go/connect"), env);
    const location = response.headers.get("location");

    expect(location).toBe("https://app.twiceover.io/#connection");
    expect(new URL(location).hash).toBe("#connection");
  });

  it("keeps /go/connect's destination hardcoded — no request input can steer it", async () => {
    const env = fakeEnv();
    const response = await worker.fetch(
      new Request(
        "https://twiceover.io/go/connect?next=https://evil.example/&redirect_to=https://evil.example/&dest=rules",
      ),
      env,
    );
    const location = response.headers.get("location");

    // Consult 0739's trip-wire: only the named, bounded keys are ever forwarded — an
    // open-redirect param is not among them — and the destination itself comes from the
    // literal map, never from anything on the request.
    expect(location).toBe("https://app.twiceover.io/#connection");
    expect(location).not.toContain("evil.example");
  });

  it("never lets a request influence the destination host", async () => {
    const env = fakeEnv();
    const response = await worker.fetch(
      new Request(
        "https://twiceover.io/go/signin?next=https://evil.example&redirect_to=https://evil.example",
      ),
      env,
    );

    const location = response.headers.get("location");
    expect(new URL(location).origin).toBe("https://app.twiceover.io");
    expect(location).not.toContain("evil.example");
  });
});

/* ── Content-Security-Policy (stock-analyst-platform#2976, ADR 0810 build order item 2,
   consult 0811 Amendment 1) ──────────────────────────────────────────────────────────
   The Worker runs first on every request (run_worker_first:true), so it is the one place
   both response paths — the /go/* redirect and the env.ASSETS.fetch fall-through — can
   carry the same header. Both are asserted here, and both are asserted to arrive on a
   CLONE: Response.redirect() and ASSETS.fetch() each return a response whose headers are
   immutable in the Workers runtime, where a direct .set() silently no-ops. That failure
   is invisible to a header-presence assertion under Node/undici, which is why the
   identity assertion below (response !== the object the path started from) is the one
   that actually pins the mechanism.

   HOTFIX (live incident, deployed then reverted-in-place same day): the first shipped
   form-action 'self' broke the hero entry-box's real submit — Chrome enforces
   form-action against the REDIRECT a form submission lands on, not only the form's own
   action= target. entry-form submits to /go/try (same-origin, fine); the Worker then
   302s to https://app.twiceover.io — cross-origin — and Chrome blocked that hop outright
   ("Sending form data to ... violates ... form-action 'self'"). No build-time scan or
   curl-based runtime check can see this: it is browser CSP enforcement over a live
   redirect chain, invisible to Node/undici and to wrangler dev + curl alike. It was
   caught only by loading the real page in a browser and submitting the form. The fix
   below is not something these unit tests can prove on their own for the same reason —
   they assert the header STRING is correct, never that a browser actually admits the
   redirect. That confirmation is a manual browser check, done alongside this change and
   after every future edit to this directive. https://app.twiceover.io is the identical
   literal GO_DESTINATIONS already permits as the only possible /go/* target (Security-
   reviewed as non-attacker-influenceable) — this widens form-action to name it
   explicitly, nothing more. */

const EXPECTED_CSP =
  "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self'; font-src 'self'; manifest-src 'self'; connect-src 'none'; form-action 'self' https://app.twiceover.io; base-uri 'none'; frame-ancestors 'none'";

const GO_LOCATIONS = {
  "/go/try": "https://app.twiceover.io/",
  "/go/connect": "https://app.twiceover.io/#connection",
  "/go/signin": "https://app.twiceover.io/#signin",
  "/go/plan": "https://app.twiceover.io/#signin?intent=core",
  "/go/plan-premium": "https://app.twiceover.io/#signin?intent=premium",
};

describe("fetch — Content-Security-Policy", () => {
  function fakeEnv() {
    return { SITE_METRICS: { writeDataPoint: vi.fn() }, ASSETS: { fetch: vi.fn() } };
  }

  beforeEach(() => vi.clearAllMocks());

  it.each(Object.keys(GO_LOCATIONS))(
    "carries the exact directive set on the %s redirect, without disturbing the redirect itself",
    async (path) => {
      const env = fakeEnv();
      const response = await worker.fetch(new Request(`https://twiceover.io${path}`), env);

      expect(response.headers.get("content-security-policy")).toBe(EXPECTED_CSP);
      expect(response.status).toBe(302);
      expect(response.headers.get("location")).toBe(GO_LOCATIONS[path]);
    },
  );

  it("carries the exact directive set on a served asset, preserving status, type and body", async () => {
    const env = fakeEnv();
    const asset = new Response("<!DOCTYPE html><p>hi</p>", {
      status: 200,
      headers: { "content-type": "text/html; charset=utf-8" },
    });
    env.ASSETS.fetch.mockResolvedValue(asset);

    const response = await worker.fetch(new Request("https://twiceover.io/"), env);

    expect(response.headers.get("content-security-policy")).toBe(EXPECTED_CSP);
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("text/html; charset=utf-8");
    expect(await response.text()).toBe("<!DOCTYPE html><p>hi</p>");
  });

  it("carries it on a non-HTML asset and on a 404 too — the header is not gated on the page-view branch", async () => {
    for (const [status, type] of [
      [200, "image/svg+xml"],
      [404, "text/html; charset=utf-8"],
    ]) {
      const env = fakeEnv();
      env.ASSETS.fetch.mockResolvedValue(new Response("x", { status, headers: { "content-type": type } }));
      const response = await worker.fetch(new Request("https://twiceover.io/favicon.svg"), env);
      expect(response.headers.get("content-security-policy")).toBe(EXPECTED_CSP);
      expect(response.status).toBe(status);
    }
  });

  /* The mechanism assertion, not the outcome assertion. A direct
     `assetResponse.headers.set(...)` passes every expectation above under Node/undici and
     silently no-ops against the Workers runtime's immutable-headers guard (ADR 0810
     Amendment 3 condition 3). Only "a new Response object came back" distinguishes them. */
  it("returns a mutable clone on both paths, never the immutable response it started from", async () => {
    const env = fakeEnv();
    const asset = new Response("<p>hi</p>", { headers: { "content-type": "text/html" } });
    env.ASSETS.fetch.mockResolvedValue(asset);

    const served = await worker.fetch(new Request("https://twiceover.io/"), env);
    expect(served).not.toBe(asset);

    const redirected = await worker.fetch(new Request("https://twiceover.io/go/try"), env);
    expect(redirected.headers.get("content-security-policy")).toBe(EXPECTED_CSP);
  });

  it("sets the header exactly once, never appending a second policy", async () => {
    const env = fakeEnv();
    env.ASSETS.fetch.mockResolvedValue(
      new Response("<p>hi</p>", { headers: { "content-type": "text/html" } }),
    );
    const response = await worker.fetch(new Request("https://twiceover.io/"), env);

    const all = [...response.headers].filter(([k]) => k === "content-security-policy");
    expect(all).toHaveLength(1);
    expect(all[0][1]).not.toMatch(/default-src[\s\S]*default-src/);
  });
});

// Blog search (#4725) writes nothing into the address, but a reader can type one by hand: the site's measurement must
// not keep it.
describe("fetch — a blog address carrying a query", () => {
  it("records the path without the query, and the referring page to its origin only", async () => {
    const env = {
      SITE_METRICS: { writeDataPoint: vi.fn() },
      ASSETS: { fetch: vi.fn().mockResolvedValue(new Response("<p>x</p>", { status: 200, headers: { "content-type": "text/html" } })) },
    };
    const request = new Request("https://twiceover.io/blog?q=secret", { headers: { referer: "https://example.com/find?q=secret" } });
    await worker.fetch(request, env);
    expect(env.SITE_METRICS.writeDataPoint).toHaveBeenCalledTimes(1);
    expect(env.SITE_METRICS.writeDataPoint.mock.calls[0][0].blobs.slice(0, 2)).toEqual(["/blog", "https://example.com"]);
    expect(JSON.stringify(env.SITE_METRICS.writeDataPoint.mock.calls[0][0])).not.toContain("secret");
  });
});

// Short addresses: those typed from a video, where no link can be pressed, and /free, which the Instagram profile shows
// (stock-analyst-platform#4776).
describe("fetch — a short address", () => {
  const GAP = "/blog/play/guess-the-gap?utm_source=short-video&utm_medium=typed&utm_campaign=gap#gg-card";
  const FREE = "/potato?utm_source=instagram&utm_medium=profile&utm_campaign=bio";
  const html = () => new Response("<p>x</p>", { status: 200, headers: { "content-type": "text/html" } });
  const fakeEnv = (status = 404) => ({
    SITE_METRICS: { writeDataPoint: vi.fn() },
    ASSETS: { fetch: vi.fn(async () => new Response("x", { status, headers: { "content-type": "text/html" } })) },
  });
  const get = (path, env, headers) => worker.fetch(new Request(`https://twiceover.io${path}`, { headers }), env);

  // As a phone types it: a capital first letter, caps lock, a trailing slash, the usual misspellings.
  it.each([
    ...["/Potato", "/POTATO", "/Potato/", "/potatoe", "/potatoes", "/Potatoes/", "/potatos"].map((path) => [path, "/potato"]),
    ...["/gap", "/gap/", "/Gap", "/GAP", "/GAP/"].map((path) => [path, GAP]),
    ...["/free", "/free/", "/Free", "/FREE", "/FREE/"].map((path) => [path, FREE]),
  ])("sends %s to %s, temporarily, with the site's policy, and counts nothing itself", async (path, location) => {
    const env = fakeEnv();
    const response = await get(path, env);

    expect.soft(response.status).toBe(302);
    expect.soft(response.headers.get("location")).toBe(location);
    expect.soft(response.headers.get("content-security-policy")).toBe(EXPECTED_CSP);
    expect.soft(env.ASSETS.fetch).not.toHaveBeenCalled();
    expect.soft(env.SITE_METRICS.writeDataPoint).not.toHaveBeenCalled();
  });

  it("ends /gap on an id the game's card has", () => {
    const card = readFileSync(new URL("../src/playables/guess-the-gap/GuessGap.astro", import.meta.url), "utf8");
    expect(card).toContain(`<section class="blk play" id="${GAP.split("#")[1]}"`);
  });

  it("copies nothing from the request", async () => {
    const query = "?utm_source=other&utm_campaign=x&next=https://evil.example/&ticker=NVDA";
    expect.soft((await get(`/Potato${query}`, fakeEnv())).headers.get("location")).toBe("/potato");
    expect.soft((await get(`/gap${query}`, fakeEnv())).headers.get("location")).toBe(GAP);
    expect.soft((await get(`/free${query}`, fakeEnv())).headers.get("location")).toBe(FREE);
  });

  it.each(["/potato/x", "/potat", "/potatoess", "/go/potato", "/book/potato", "/gaps", "/gap/x", "/freee", "/free/x"])(
    "leaves %s to the assets, which answer 404, and counts nothing",
    async (path) => {
      const env = fakeEnv(404);
      const response = await get(path, env);

      expect.soft(response.status).toBe(404);
      expect.soft(env.ASSETS.fetch).toHaveBeenCalledTimes(1);
      expect.soft(env.SITE_METRICS.writeDataPoint).not.toHaveBeenCalled();
    },
  );

  it.each(["/potato", "/potato/"])("serves the page at %s, never a redirect to itself, and counts one view", async (path) => {
    const env = fakeEnv();
    env.ASSETS.fetch.mockImplementation(async () => html());
    expect.soft((await get(path, env)).status).toBe(200);
    expect.soft(env.SITE_METRICS.writeDataPoint).toHaveBeenCalledTimes(1);
    expect.soft(env.SITE_METRICS.writeDataPoint).toHaveBeenCalledWith({ blobs: [path, "", "", "", "", ""], indexes: [path] });
  });

  it("counts one visit for the two requests of a misspelling, of /gap and of /free, under the tags written here", async () => {
    for (const [typed, row] of [["/Potatoes", ["/potato", "", "", "", "", ""]], ["/Gap", ["/blog/play/guess-the-gap", "", "short-video", "typed", "gap", ""]], ["/free", ["/potato", "", "instagram", "profile", "bio", ""]]]) {
      const env = fakeEnv();
      env.ASSETS.fetch.mockImplementation(async () => html());
      const first = await get(typed, env);
      await get(first.headers.get("location"), env);
      expect.soft(env.SITE_METRICS.writeDataPoint.mock.calls).toEqual([[{ blobs: row, indexes: [row[0]] }]]);
    }
  });

  it("names a press from the page, under its tags, and hands the app the stock and the tags alone", async () => {
    const env = fakeEnv();
    const press = "/go/try?ticker=nvda&utm_source=short-video&utm_medium=typed&utm_campaign=potato&at=potato";
    const response = await get(press, env, { "sec-fetch-site": "same-origin" });
    expect.soft(response.headers.get("location")).toBe("https://app.twiceover.io/?utm_source=short-video&utm_medium=typed&utm_campaign=potato&ticker=NVDA");
    expect.soft(env.SITE_METRICS.writeDataPoint.mock.calls[0][0].blobs).toEqual(["/go/try@potato", "", "short-video", "typed", "potato", ""]);
  });
});
