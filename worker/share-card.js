/**
 * The preview of a shared /go/try link (stock-analyst-platform#4594). A robot that draws a link's card gets a small
 * page with a title, a line and a picture; everyone else is sent on to the app, which answers no such robot. The
 * words are the Designer's (share-card-note.md). The pictures are drawn at build, one per listed symbol
 * (scripts/gen-share-cards.mjs): nothing is drawn on a request, and a symbol we do not list gets the card with none.
 */
const SITE = "https://twiceover.io";

/** Where a symbol's picture is, or the one with no symbol. Change the 1 when the drawing changes: every service
 *  keeps a picture by its address. */
export const cardPath = (symbol) => `/share-card/1/${symbol ?? "no-symbol"}.png`;

/** The robots that draw a link's card: the group of their own in public/robots.txt. "WhatsApp/" counts only at the
 *  start, where WhatsApp's and Signal's link previews write it: a reader's in-app browser names itself further on. */
export const PREVIEW_ROBOTS = /Twitterbot|Discordbot|Slackbot-LinkExpanding|LinkedInBot|facebookexternalhit|TelegramBot|redditbot|^WhatsApp\//i;

/** The one reading of the browser's name in this Worker, and ci/check-worker-source.mjs holds it to this statement:
 *  tested against the list above and gone, never bound, stored or passed on. */
export function isPreviewRobot(request) {
  return PREVIEW_ROBOTS.test(request.headers.get("user-agent") ?? "");
}

/** The three strings. `symbol` is null when the link names none or one we do not list. */
export function cardWords(symbol) {
  const line = "projected prices with their dates, and what would prove each one wrong. No account needed.";
  const horizons = "at 2 weeks, 3 months and 6 months.";
  return symbol
    ? {
        title: `$${symbol}: our projected prices`,
        description: `Our analysis of ${symbol}: ${line}`,
        alt: `TwiceOver. $${symbol}, our projected prices ${horizons}`,
      }
    : {
        title: "Projected prices for US stocks and funds",
        description: `Our analysis of a US stock or fund: ${line}`,
        alt: `TwiceOver. Projected prices ${horizons}`,
      };
}

/**
 * The page a preview robot reads. `ticker` and `tags` are the link's, already held to their patterns (index.js), so
 * no other text of the request reaches the page. A symbol is listed when its picture is there. `og:url` keeps the
 * tags: a service that sends a card's click there still sends one that counts as shared.
 */
export async function previewPage(ticker, tags, env) {
  const listed = ticker && (await env.ASSETS.fetch(new Request(SITE + cardPath(ticker), { method: "HEAD" }))).ok;
  const symbol = listed ? ticker : null;
  const { title, description, alt } = cardWords(symbol);
  const query = [...(ticker ? [["ticker", ticker]] : []), ...tags].map(([key, value]) => `${key}=${value}`).join("&amp;");
  const properties = [
    ["og:title", title],
    ["og:description", description],
    ["og:type", "website"],
    ["og:site_name", "TwiceOver"],
    ["og:url", `${SITE}/go/try${query ? `?${query}` : ""}`],
    ["og:image", SITE + cardPath(symbol)],
    ["og:image:width", "1200"],
    ["og:image:height", "630"],
    ["og:image:alt", alt],
  ];
  const html = [
    "<!doctype html>",
    '<html lang="en">',
    "<head>",
    '<meta charset="utf-8">',
    `<title>${title}</title>`,
    ...properties.map(([name, value]) => `<meta property="${name}" content="${value}">`),
    '<meta name="twitter:card" content="summary_large_image">',
    "</head>",
    `<body><p>${description}</p></body>`,
    "</html>",
  ].join("\n");
  return new Response(html, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
}
