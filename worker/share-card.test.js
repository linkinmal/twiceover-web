// The preview of a shared /go/try link (stock-analyst-platform#4594): who gets the card's page, what it says, and
// that a robot's fetch writes no row.
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import worker from "./index.js";
import { PREVIEW_ROBOTS } from "./share-card.js";

/** A site that drew cards for these symbols, and the one with none. */
function site(...symbols) {
  const drawn = new Set(["no-symbol", ...symbols].map((s) => `https://twiceover.io/share-card/1/${s}.png`));
  return {
    SITE_METRICS: { writeDataPoint: vi.fn() },
    ASSETS: { fetch: vi.fn(async (request) => new Response(null, { status: drawn.has(request.url) ? 200 : 404 })) },
  };
}

const ask = (path, agent, env = site("NVDA", "JPM")) =>
  worker.fetch(new Request(`https://twiceover.io${path}`, { headers: agent ? { "user-agent": agent } : {} }), env).then(async (res) => ({ res, html: await res.text(), env }));

const meta = (html, name) => new RegExp(`<meta (?:property|name)="${name}" content="([^"]*)">`).exec(html)?.[1];

const ROBOTS = [
  "Twitterbot/1.0",
  "Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)",
  "Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)",
  "LinkedInBot/1.0 (compatible; Mozilla/5.0; Apache-HttpClient +http://www.linkedin.com)",
  "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)",
  "TelegramBot (like TwitterBot)",
  "Mozilla/5.0 (compatible; redditbot/1.0; +http://www.reddit.com/feedback)",
  "WhatsApp/2.22.20.72 A",
  "WhatsApp/2.22.19.78 I",
  // Signal's apps, on Android, iOS and desktop.
  "WhatsApp/2",
  // Messages on an iPhone, as third parties report it.
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_11_1) AppleWebKit/601.2.4 (KHTML, like Gecko) Version/9.0.1 Safari/601.2.4 facebookexternalhit/1.1 Facebot Twitterbot/1.0",
];

// Readers, the apps' own browsers included: each is sent on as before.
const PEOPLE = [
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1",
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/FBIOS;FBAV/500.0]",
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 LinkedInApp",
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Twitter for iPhone",
  // An in-app browser that names WhatsApp after the browser's own string is a reader, not a preview.
  "Mozilla/5.0 (Linux; Android 14; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/130.0.0.0 Mobile Safari/537.36 WhatsApp/2.24.20.89",
  "",
];

describe("a preview robot on /go/try", () => {
  it.each(ROBOTS)("gets the card's page, and writes no row: %s", async (agent) => {
    const { res, html, env } = await ask("/go/try?ticker=NVDA&utm_source=share", agent);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("text/html; charset=utf-8");
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("content-security-policy")).toContain("default-src 'none'");
    expect(meta(html, "og:title")).toBe("$NVDA: our projected prices");
    expect(env.SITE_METRICS.writeDataPoint).not.toHaveBeenCalled();
  });

  it("carries the Designer's words, the symbol's picture and the link's own address", async () => {
    const { html } = await ask("/go/try?ticker=nvda&utm_source=share&utm_campaign=NVDA&x=%22%3E", ROBOTS[0]);
    expect(Object.fromEntries(["og:title", "og:description", "og:type", "og:site_name", "og:url", "og:image", "og:image:width", "og:image:height", "og:image:alt", "twitter:card"].map((n) => [n, meta(html, n)]))).toEqual({
      "og:title": "$NVDA: our projected prices",
      "og:description": "Our analysis of NVDA: projected prices with their dates, and what would prove each one wrong. No account needed.",
      "og:type": "website",
      "og:site_name": "TwiceOver",
      "og:url": "https://twiceover.io/go/try?ticker=NVDA&amp;utm_source=share&amp;utm_campaign=NVDA",
      "og:image": "https://twiceover.io/share-card/1/NVDA.png",
      "og:image:width": "1200",
      "og:image:height": "630",
      "og:image:alt": "TwiceOver. $NVDA, our projected prices at 2 weeks, 3 months and 6 months.",
      "twitter:card": "summary_large_image",
    });
    expect(html).not.toMatch(/x=|%22/);
  });

  it.each([
    ["the app's copied link", "utm_source=share&utm_medium=app&utm_campaign=NVDA", "&amp;utm_source=share&amp;utm_medium=app&amp;utm_campaign=NVDA"],
    ["markup, a line break and a long run", `utm_source=%22%3E%3Cscript%3E&utm_medium=a%0D%0Ab&utm_campaign=${"a".repeat(65)}`, ""],
    ["an empty tag, a space, a tag we do not know", "utm_source=&utm_medium=a+b&utm_term=x&at=box", ""],
  ])("keeps on og:url only the tags fit to print: %s", async (_name, query, kept) => {
    const { html } = await ask(`/go/try?ticker=NVDA&${query}`, ROBOTS[0]);
    expect(meta(html, "og:url")).toBe(`https://twiceover.io/go/try?ticker=NVDA${kept}`);
    expect(html).not.toContain("<script");
  });

  it.each([
    ["no symbol", "/go/try", "https://twiceover.io/go/try"],
    ["a symbol we do not list", "/go/try?ticker=ZZZZZZ", "https://twiceover.io/go/try?ticker=ZZZZZZ"],
    ["text that is not a symbol", "/go/try?ticker=%3Cscript%3E", "https://twiceover.io/go/try"],
  ])("gets the card with none for %s, and no text of the link", async (_name, path, url) => {
    const { html } = await ask(path, ROBOTS[1]);
    expect(meta(html, "og:title")).toBe("Projected prices for US stocks and funds");
    expect(meta(html, "og:description")).toBe("Our analysis of a US stock or fund: projected prices with their dates, and what would prove each one wrong. No account needed.");
    expect(meta(html, "og:image")).toBe("https://twiceover.io/share-card/1/no-symbol.png");
    expect(meta(html, "og:url")).toBe(url);
    expect(html).not.toContain("<script");
  });

  it("names the robots that robots.txt lets read the site, and no other", () => {
    const robots = readFileSync(new URL("../public/robots.txt", import.meta.url), "utf8");
    const group = robots.slice(0, robots.indexOf("User-agent: *")).match(/^User-agent: .+$/gm).map((l) => l.slice("User-agent: ".length));
    expect(PREVIEW_ROBOTS.source.split("|").map((name) => name.replace(/^\^|\\\/$/g, ""))).toEqual(group);
  });
});

describe("a person on /go/try", () => {
  it.each(PEOPLE)("is sent on to the app as before, and counted: %s", async (agent) => {
    const { res, env } = await ask("/go/try?ticker=NVDA&utm_source=share", agent);
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("https://app.twiceover.io/?utm_source=share&ticker=NVDA");
    expect(env.SITE_METRICS.writeDataPoint).toHaveBeenCalledTimes(1);
    expect(env.ASSETS.fetch).not.toHaveBeenCalled();
  });

  it("and a robot on any other route is redirected too", async () => {
    const { res } = await ask("/go/connect", ROBOTS[0]);
    expect(res.status).toBe(302);
  });
});
