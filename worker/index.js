// Thin Worker in front of the static site (twiceover-web's first-ever Worker code).
// Realizes ADR 0136 Option D — cookieless, first-party site measurement written to the
// SITE_METRICS Analytics Engine dataset. Three call sites:
//   1. a page-view record on every HTML page served (MQ1, MQ3-referrer/UTM, MQ4);
//   2. a stylesheet-load record on every /_astro/*.css answered 200, which counts
//      browsers apart from bots that fetch only the HTML (stock-analyst-platform#4704);
//   3. a click-event record on every redirect route (MQ2), each a same-origin redirect
//      to app.twiceover.io forwarding ONLY a named, bounded set of keys — the three UTM
//      keys, plus `ticker` on /go/try and the support form's `category`/`ref` (#3237).
//      "every /go/* route" until stock-analyst-platform#3266: `/contact` joined the same
//      map, so the set is GO_PATHS, not a `/go/` prefix.
//
// Emitted fields are EXACTLY six, exhaustively (ADR 0136 / consult 0163):
//   path, referrer (origin only), utm_source, utm_medium, utm_campaign, country.
// On a press of a home-page control `path` also names the control (see pressPath).
// No IP, cookie, or hash/identifier of any kind is read, retained, or written anywhere.
// The browser's name is read in one place, on /go/try, to tell a link-preview robot from a
// person (share-card.js), and is not kept. ci/check-worker-source.mjs asserts this at the source level
// (denylist + writeDataPoint allowlist + console.* coverage) in the verify job every deploy needs.
//
// run_worker_first:true (wrangler.jsonc) lets this Worker see page navigations before
// falling through to env.ASSETS.fetch(request); assets otherwise serve without it. That
// same property is why the site's Content-Security-Policy is set here (see
// CONTENT_SECURITY_POLICY below, stock-analyst-platform#2976): this is the one place both
// the /go/* redirect and the static-asset response can be given the identical header.

// The site→app routing contract (ai-team/growth/site-app-seam.md §3, #1754): every
// crossing from twiceover-web to app.twiceover.io goes through one of these same-origin
// /go/* redirects — no page ever links straight to the app origin. Each is also a
// separately measurable click (MQ2). CORRECTED for stock-analyst-platform#2541 (ADR 0742):
// they no longer all land on the identical app entry point — /go/signin and /go/connect
// deep-link their own hash routes, and the app decides what a visitor actually sees there.
//   /go/try     — the hero entry-box demo (ticker forwarding is a separate, gated build)
//               — and /pricing's Free card "Run a free analysis" CTA (#2513)
//   /go/connect — the hero + closing-band "Connect read-only →" CTA
//   /go/signin  — the header "Sign in" slot
//   /go/plan    — /pricing's Core card "Start 14-day trial" CTA (#2514)
//   /go/plan-premium — /pricing's Premium card "Start 14-day trial" CTA (#3829, ADR 0912
//               Amendment 1). Its own route, not `/go/plan?tier=premium`: the forwarder drops
//               unnamed params and the intent is baked into each literal (see `/go/plan` below).
//   /contact    — the site's own footer/FAQ Contact link (ADR 0859/0870, #3266). The one
//                 entry NOT under /go/*, and deliberately so: it is a PUBLIC URL people
//                 typed, bookmarked and linked to while it was a static page, so the URL
//                 has to keep working. It is the same mechanism, not an exception to it —
//                 which is why it lives in this map rather than in a branch of its own.
import { isAnalysisPath, livePage } from "./analysis.js";
import { isPreviewRobot, previewPage } from "./share-card.js";

const APP_TRY_URL = "https://app.twiceover.io/";

/**
 * Per-route app destination — HARDCODED, one literal per route, never derived from anything in the
 * request (#2520, founder-directed). Consult 0739's trip-wire is explicit that a /go/* destination
 * becoming "dynamic or attacker-influenceable" reopens it, so this stays a closed literal map: no
 * `next=`/`redirect_to=` param is read, and an unlisted path can't reach the redirect at all.
 *
 * `/go/signin` opens the app's auth screen (`#signin`) directly instead of dropping the visitor on
 * the app root to go find it — the founder's ask, and `#signin` is an established deep-link target
 * (`apps/web/src/shell/route.ts` parses it; `PlansSurface.tsx` already links `#signin?intent=`).
 *
 * `/go/connect` deep-links `#connection` (stock-analyst-platform#2541, ADR 0742). **This reverses
 * this comment's own previous claim** that it "deliberately still lands on the root" because
 * "opening the connector needs an account AND a Core trial first, which is an unsolved UX problem":
 * #2527 solved it. The app's `ConnectionRoute` gates that hash itself, so the site can point
 * straight at the thing its CTA names rather than hiding it behind a generic landing.
 *
 * **What that gate does is no longer what this comment used to say** (ADR 0742 Amendment 1 and ADR
 * 0748 Amendment 3, both 2026-08-28, off the founder decision on epic
 * stock-analyst-platform#2811 — a signed-up Free account may connect a brokerage read-only).
 * `ConnectionRoute` now branches on **session status alone**: any signed-in visitor reaches the
 * connector, Free included, and a signed-out one goes to `#signin?dest=connection`. The two claims
 * this comment carried are both dead — Free is not sent to `#plans?dest=connection` (that road is
 * deleted, not widened), and the sign-in target no longer carries `intent=core` (nothing is left for
 * it to select). The "three transitions" framing goes with them: there are two, and Amendment 3
 * struck this page's own caption that disclosed the third (stock-analyst-platform#2852).
 *
 * `/go/plan` below is unaffected — that is the subscribe road, where a Core intent is still real.
 *
 * `/go/plan` opens the auth screen carrying the Core plan intent, and `/go/plan-premium` the Premium
 * one (stock-analyst-platform#2514; #3829 for Premium, whose intent the app accepts in PLAN_INTENTS,
 * site-app-seam.md §3 row 4). Two details there are load-bearing, and §3 v1.1 had to correct both
 * after the app shipped — each fails SILENTLY, returning a correct-looking 302 to the right origin:
 *   - the carrier is **`intent`**, not `plan`. The app's `plan` field is a pre-ADR-0404 dead branch
 *     that `authHashRoute.ts` no longer reads at all.
 *   - it rides **inside the hash fragment**, never the query string. `parseAuthHashRoute()` splits
 *     the hash on "?" and parses that substring; `buildAppRedirect()` re-serializes onto
 *     `searchParams`, which that parser never looks at. So the intent is baked into this literal
 *     rather than passed as a param — the UTM keys still ride the query beside it, untouched.
 *
 * `/contact` (ADR 0870 Decision 4, stock-analyst-platform#3266) is a PATH WITH NO HASH — the one
 * entry that deliberately does not deep-link one, and the reason is the `/go/plan` history two
 * paragraphs up. 0870's whole point is that this site stops knowing the app's hash grammar: the
 * app's own Worker turns `app.twiceover.io/contact` into `/?<query>#contact` on its own origin.
 * Do NOT bake `#contact` into the literal. A hash-free base is what lets the forwarder emit
 * `category` and `ref` on the QUERY, which is where the app reads them (0870 Decision 2); behind
 * a fragment nothing reads them, and the redirect would still look correct — a 302 to the right
 * origin, with every feedback submission arriving uncategorised and nothing failing.
 *
 * (This paragraph sits outside the map rather than beside the entry because
 * `ci/check-entry-box.mjs` scans GO_DESTINATIONS' raw bytes for request-input references and does
 * not exempt comments, so prose naming the forwarding mechanism reads to it as the mechanism.)
 */
export const GO_DESTINATIONS = {
  "/go/try": APP_TRY_URL,
  "/go/connect": `${APP_TRY_URL}#connection`,
  "/go/signin": `${APP_TRY_URL}#signin`,
  "/go/plan": `${APP_TRY_URL}#signin?intent=core`,
  "/go/plan-premium": `${APP_TRY_URL}#signin?intent=premium`,
  // See the note above this map on why `/contact` carries no hash. Do not add one.
  "/contact": `${APP_TRY_URL}contact`,
};

const GO_PATHS = new Set(Object.keys(GO_DESTINATIONS));

/**
 * Short addresses that stand for a longer one (stock-analyst-platform#4776). Each spelling is listed whole, and
 * matched in lower case with one trailing "/" taken off, so a phone's capitals still arrive. The destination is a
 * literal on this site: nothing of the request is copied onto it.
 *
 * All but /free are typed by a viewer from a video, where no link can be pressed. /free is pressed: it is the one
 * link on our Instagram profile, which shows a link's raw address, so the tags cannot be in it. It is Instagram's
 * alone, since every visit through it is counted as Instagram's.
 *
 * /potato is a page of its own (src/pages/potato.astro), counted under its own path; it puts the video's tags on its
 * ways into the app itself. The other spellings lead to it. /gap leads to the guessing game, whose view is counted
 * under the tags written here; it opens on the game's card. A redirect writes no row, since the page it leads to is counted and a row here as well
 * would count the visit twice. Each is a 302, so an address can lead somewhere else later.
 */
const GAP = "/blog/play/guess-the-gap?utm_source=short-video&utm_medium=typed&utm_campaign=gap#gg-card";
const FREE = "/potato?utm_source=instagram&utm_medium=profile&utm_campaign=bio";
const TYPED_ADDRESSES = new Map([...["/potato", "/potatoe", "/potatoes", "/potatos"].map((spelling) => [spelling, "/potato"]), ["/gap", GAP], ["/free", FREE]]);

/** Where a typed address leads, or undefined. Not exported: the runtime reads every export of this module as a handler. */
function typedAddress(pathname) {
  // The page itself; the assets answer both, and take the "/" off keeping any tags the visitor came with.
  if (pathname === "/potato" || pathname === "/potato/") return undefined;
  return TYPED_ADDRESSES.get(pathname.toLowerCase().replace(/\/$/, ""));
}

/**
 * The site-wide Content-Security-Policy (stock-analyst-platform#2976, ADR 0810 build order
 * item 2, corrected by consult 0811 Amendment 1). Set here rather than in a static-assets
 * _headers file because the /go/* branch below never touches the asset pipeline at all —
 * this Worker is the one place both response paths can carry the same policy.
 *
 * `connect-src 'none'` is the load-bearing one: it makes fetch / XHR / WebSocket /
 * sendBeacon structurally impossible in the browser regardless of what any future script
 * on this site contains, backstopping ci/check-entry-box.mjs's build-time scan of the same
 * calls. `script-src 'self'` stays strict with no exception — the two formerly inline
 * blocks now ship from public/js/ (consult 0811 Amendment 1, corrected (b)).
 *
 * `style-src` carries 'unsafe-inline' as a HUMAN-DECIDED carve-out, not Security's
 * recommendation. Security recommended 'unsafe-hashes' plus a per-value sha256 allowlist
 * over the 14 inline style= attributes and the SVG <style> block; the human chose
 * 'unsafe-inline' in chat 2026-08-30, accepting the residual UI-redress / CSS-injection
 * risk that a hash allowlist would have closed. Recorded in consult 0811 Amendment 1
 * §Carve-out decision; narrowing it later is a build change, not a directive rewrite.
 *
 * `form-action 'self' https://app.twiceover.io` — HOTFIX, same day as first ship. The
 * hero entry-box's <form id="entry-form" method="get" action="/go/try"> submits
 * same-origin (fine under 'self' alone), but this Worker's own /go/try response is a
 * 302 to app.twiceover.io — and Chrome enforces form-action against the REDIRECT a form
 * submission lands on, not only the form's own action= target. 'self' alone blocked that
 * hop outright, breaking the site's real, JS-free ticker-read demo in production. No
 * build-time scan or curl-based runtime check surfaces this — it is browser-only CSP
 * enforcement over a live redirect chain; it was caught by loading the page in a real
 * browser and submitting the form. https://app.twiceover.io is the identical literal
 * GO_DESTINATIONS already permits as the only possible /go/* target (Security-reviewed
 * as a closed, non-attacker-influenceable map) — naming it here is not a new exposure,
 * only stating explicitly what the redirect already always did.
 */
const CONTENT_SECURITY_POLICY =
  "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; " +
  "img-src 'self'; font-src 'self'; manifest-src 'self'; connect-src 'none'; " +
  "form-action 'self' https://app.twiceover.io; base-uri 'none'; frame-ancestors 'none'";

/**
 * Attach the policy to a response that may not accept header writes. Both sources here —
 * Response.redirect() and env.ASSETS.fetch() — return responses whose headers are
 * immutable in the Workers runtime, where a direct .set() silently no-ops rather than
 * throwing (ADR 0810 Amendment 3, condition 3). Re-wrapping is the fix; the accompanying
 * test asserts a NEW object comes back, because header-presence alone cannot tell the two
 * implementations apart outside the real runtime.
 */
function withCsp(response) {
  const out = new Response(response.body, response);
  out.headers.set("Content-Security-Policy", CONTENT_SECURITY_POLICY);
  return out;
}

const UTM_KEYS = ["utm_source", "utm_medium", "utm_campaign"];

/** The three UTM values, each "" when absent. Never any other query key. */
export function readUtm(searchParams) {
  const utm = {};
  for (const key of UTM_KEYS) utm[key] = searchParams.get(key) ?? "";
  return utm;
}

/** A tag a preview's page may repeat: a short run of letters, digits, "-" and "_", as every tag we write is. */
const SHARE_TAG = /^[A-Za-z0-9_-]{1,64}$/;

/** The link's UTM tags that are fit to print, as [key, value] pairs. Any other key or value is left off. */
export function readShareTags(searchParams) {
  return UTM_KEYS.map((key) => [key, searchParams.get(key)]).filter(([, value]) => value !== null && SHARE_TAG.test(value));
}

/**
 * Origin only of the referring site (e.g. "https://google.com"), never the full URL or
 * query string. "" when absent, malformed, or same-origin (an internal nav is not a
 * channel). This is the ONLY thing read from the referer header.
 */
export function refererOrigin(referer, selfOrigin) {
  if (!referer) return "";
  try {
    const origin = new URL(referer).origin;
    return origin === selfOrigin ? "" : origin;
  } catch {
    return "";
  }
}

/** A page view is a GET that resolved to a 200 HTML document — not an asset, not a 404. */
export function isHtmlPageView(request, response) {
  return (
    request.method === "GET" &&
    response.status === 200 &&
    (response.headers.get("content-type") || "").toLowerCase().includes("text/html")
  );
}

/**
 * A browser stylesheet load (stock-analyst-platform#4704, Security option B): a GET
 * answered 200 for one of the site's bundled stylesheets under /_astro/. Simple bots fetch
 * the HTML and skip the stylesheet; browsers fetch it, so these rows beside the page views
 * estimate browsers. Since #4368 a page carries its styles and links the file for print alone
 * (src/styles-in-page.mjs): a browser still fetches it, after the page rather than before it. A 304 revalidation is not counted: the file is served with
 * `max-age=0, must-revalidate`, so a browser that already holds it answers from its cache
 * after a 304, and the count is first loads per browser cache, not page loads.
 */
const ASTRO_CSS = /^\/_astro\/[^/]+\.css$/;

export function isStylesheetLoad(request, response, pathname) {
  return (
    request.method === "GET" &&
    response.status === 200 &&
    ASTRO_CSS.test(pathname) &&
    (response.headers.get("content-type") || "").toLowerCase().includes("text/css")
  );
}

/**
 * A load of one of two script files (ADR 1197 Decision 7): a GET answered 200 with JavaScript for that exact path,
 * once per browser cache (a 304 is not counted). Nothing typed can ride on it: the request carries no query of the
 * reader's.
 *   - the blog search's data file, asked for on the box's first focus: browsers that opened the box;
 *   - the past-breakevens tool page's script (stock-analyst-platform#4764): browsers that opened the page, which a
 *     page view alone does not tell from a crawler.
 */
// Not exported: the runtime reads every export of this module as a handler.
const COUNTED_SCRIPTS = new Set(["/js/blog-search-index.js", "/js/blog-past-breakevens.js"]);

export function isCountedScriptLoad(request, response, pathname) {
  return (
    request.method === "GET" &&
    response.status === 200 &&
    COUNTED_SCRIPTS.has(pathname) &&
    (response.headers.get("content-type") || "").toLowerCase().includes("javascript")
  );
}

/**
 * The stylesheet's path with Astro's 8-character content hash removed, so one bundle keeps
 * one `path` value across builds: "/_astro/cookies.DNSRbHxL.css" -> "/_astro/cookies.css".
 * The name before the hash is Astro's chunk name (the site layout's bundle, the blog
 * layout's "_rest_" bundle, and per-page extras), and each is the same file for every
 * visitor. A path without that hash shape is kept as it is.
 */
export function stylesheetMetricPath(pathname) {
  return pathname.replace(/^(\/_astro\/[^/]+?)\.[A-Za-z0-9_-]{8}\.css$/, "$1.css");
}

/** The bounded ticker pattern — identical to twiceover-app's admission-client.ts. */
export const TICKER_PATTERN = /^[A-Z]{1,6}$/;

/**
 * The typed ticker, normalized then bounded — or null when absent or out of pattern.
 * Normalize-then-validate (not validate-only) so a lower-case "nvda" is carried rather
 * than silently dropped; anything still outside /^[A-Z]{1,6}$/ after that is discarded,
 * never forwarded. Public data by construction (consult 0739), so it may travel in a
 * query string to our own Worker. This value is never written to site metrics (consult 0163). A link may name
 * its stock in its own campaign tag, as a stock page's run button and the app's copy-link do, and site metrics
 * record a campaign tag.
 */
export function readTicker(searchParams) {
  const raw = searchParams.get("ticker");
  if (!raw) return null;
  const normalized = raw.trim().toUpperCase();
  return TICKER_PATTERN.test(normalized) ? normalized : null;
}

/* ── The /contact deep-link params (stock-analyst-platform#3237) ──────────────
   ADR 0859 makes twiceover.io/contact a redirect into the app-hosted support form.
   support-request-form.md §6 gives that form two deep-link params, and this Worker
   is the only thing standing between the public URL and the form: whatever it does
   not forward arrives as an empty field on a page that renders correctly, so the
   failure is invisible to CI and to the user alike.

   Bounded here BEFORE the value leaves this origin, then written with
   URLSearchParams.set() — the same two-step consult 0739 pinned for the ticker,
   for the same reason (raw concatenation into `Location` is the CRLF seam).

   Matched STRICTLY, not normalized: §6 rules that "anything else is ignored
   silently … an unvalidated parameter is never echoed into the DOM," and both
   values are machine-minted (a link the app itself writes), never typed. The
   ticker normalizes because a human types it into a field; these do not. */

/** The closed category set the support form accepts (support-request-form.md §6). */
const SUPPORT_CATEGORIES = new Set(["billing", "broker", "read", "feedback", "other"]);

/** The Read-reference shape the form accepts — 8 lowercase hex, exactly what
 *  twiceover-app's `ErrorReferenceChip` renders (support-request-form.md §3/§6). */
const SUPPORT_REF_PATTERN = /^[0-9a-f]{8}$/;

/** The requested support category, or null when absent or outside the closed set. */
export function readSupportCategory(searchParams) {
  const raw = searchParams.get("category");
  if (!raw) return null;
  return SUPPORT_CATEGORIES.has(raw) ? raw : null;
}

/** The Read reference, or null when absent or off the 8-hex shape. Carries no personal
 *  data by construction (AC-S2.2): a reference id is not an email or an account id. */
export function readSupportRef(searchParams) {
  const raw = searchParams.get("ref");
  if (!raw) return null;
  return SUPPORT_REF_PATTERN.test(raw) ? raw : null;
}

/**
 * Build the /go/* -> app redirect URL by re-serializing ONLY a NAMED, BOUNDED set of keys
 * onto the app base (consult 0163 finding): the three UTM keys, plus `ticker` where the
 * caller opts in, plus the support form's `category`/`ref` (#3237). The incoming query
 * string is NEVER spread or passed through — any other param a link generator or user
 * appended is dropped here, and so is any named param whose value is out of bounds.
 */
export function buildAppRedirect(baseUrl, searchParams, { forwardTicker = false, forwardCampaign = true } = {}) {
  const dest = new URL(baseUrl);
  for (const key of UTM_KEYS) {
    if (key === "utm_campaign" && !forwardCampaign) continue;
    const value = searchParams.get(key);
    if (value) dest.searchParams.set(key, value);
  }
  // Only /go/try opts in (#2520). Every value goes through URLSearchParams.set(), never
  // string concatenation — consult 0739's added guardrail: concatenating an unvalidated
  // value into the Location header is the CRLF-injection seam. Bounding it here as well
  // is defence in depth; twiceover-app's admission-client.ts validates it again on arrival.
  if (forwardTicker) {
    const ticker = readTicker(searchParams);
    if (ticker) dest.searchParams.set("ticker", ticker);
  }
  // The support form's two deep-link params (#3237). Unconditional, unlike the ticker:
  // with no /contact entry in GO_DESTINATIONS yet, an opt-in flag would have no truthy
  // caller, making the forwarding a declaration nothing produces. Both bounds are closed
  // sets, so forwarding them on a route with no use for them is inert — and the /contact
  // route, when it lands, needs no second change here.
  const category = readSupportCategory(searchParams);
  if (category) dest.searchParams.set("category", category);
  const ref = readSupportRef(searchParams);
  if (ref) dest.searchParams.set("ref", ref);
  return dest.toString();
}

/**
 * Whether a /go/try crossing may carry its campaign to the app. On a stock page's button (medium `analysis`
 * or `analysis-search`) and on the app's copied link (source `share`) the campaign is the ticker, and the app
 * writes a campaign beside the reader's subject key: a ticker next to a user identifier (Security S5,
 * stock-analyst-platform#4594). The site's own row keeps it, where there is no identity.
 */
export function campaignMayCross(searchParams) {
  return !(searchParams.get("utm_medium")?.startsWith("analysis") || searchParams.get("utm_source") === "share");
}

/**
 * Our own pages' controls, by route (stock-analyst-platform#4746, #4594): the `at` values each one may
 * name. The entry box's button sends `at=box` on its GET; block 2's and the closing band's Connect links
 * carry `?at=book` and `?at=band`; a stock page's "Run it now" carries `at=analysis`; /book's analysis links
 * and stock box carry `at=record`, which still says the press came from there when the tags are the
 * visitor's own (#4707); /potato's carry `at=potato` for the same reason (#4776). `at` changes the metric's `path` and nothing else: buildAppRedirect copies named keys
 * only, so it never reaches the app.
 */
const OWN_PRESSES = { "/go/try": ["box", "analysis", "record", "potato"], "/go/connect": ["book", "band"] };

/**
 * The `path` a /go/* click is recorded under: `/go/connect@book` for a known control's press sent from
 * our own page, the route alone for anything else. `Sec-Fetch-Site` is the browser's own word for where
 * the request started, so a copied, shared or crawled link is not counted as a press. It is compared,
 * never recorded. A browser that does not send it is counted under the route alone.
 */
export function pressPath(pathname, searchParams, fetchSite) {
  const at = searchParams.get("at");
  if (fetchSite !== "same-origin" || !OWN_PRESSES[pathname]?.includes(at)) return pathname;
  return `${pathname}@${at}`;
}

/**
 * The single write path into SITE_METRICS. The destructured parameter names AND the blobs
 * array below are the exhaustive six-field contract the deploy gate enforces; changing
 * either without updating the gate fails the deploy.
 */
function writeSiteMetric(env, { path, referrer, utm_source, utm_medium, utm_campaign, country }) {
  env.SITE_METRICS.writeDataPoint({
    blobs: [path, referrer, utm_source, utm_medium, utm_campaign, country],
    indexes: [path],
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const country = (request.cf && request.cf.country) || "";

    // A robot drawing the card of a shared link asks here (stock-analyst-platform#4594). It gets the card's page
    // instead of the app, and writes no row: its fetch is not a visit.
    if (url.pathname === "/go/try" && isPreviewRobot(request)) {
      return withCsp(await previewPage(readTicker(url.searchParams), readShareTags(url.searchParams), env));
    }

    // A short address (TYPED_ADDRESSES above): on to its page, which does the counting.
    const typed = typedAddress(url.pathname);
    if (typed) return withCsp(new Response(null, { status: 302, headers: { location: typed } }));

    // MQ2 — a /go/* CTA click. Log, then 302 to the app forwarding only the named,
    // bounded keys `buildAppRedirect` enumerates — never the incoming query wholesale.
    if (GO_PATHS.has(url.pathname)) {
      const referrer = refererOrigin(request.headers.get("referer"), url.origin);
      const path = pressPath(url.pathname, url.searchParams, request.headers.get("sec-fetch-site"));
      try {
        writeSiteMetric(env, { path, referrer, ...readUtm(url.searchParams), country });
      } catch {
        // A metrics write must never break the redirect.
      }
      return withCsp(
        Response.redirect(
          buildAppRedirect(GO_DESTINATIONS[url.pathname], url.searchParams, {
            forwardTicker: url.pathname === "/go/try",
            forwardCampaign: url.pathname !== "/go/try" || campaignMayCross(url.searchParams),
          }),
          302,
        ),
      );
    }

    // Serve the asset first, then record a page view only for real HTML documents. An AE
    // failure (e.g. quota) must never prevent the page from being served.
    //
    // The stock pages are changed as they are served (worker/analysis.js). The asset is asked for bare, so no
    // conditional header can get a 304 and leave the browser showing its own copy with an expired price.
    const analysis = isAnalysisPath(url.pathname);
    if (analysis && url.pathname !== url.pathname.toLowerCase()) {
      return withCsp(Response.redirect(`${url.origin}${url.pathname.toLowerCase()}${url.search}`, 301));
    }
    let response = await env.ASSETS.fetch(analysis ? new Request(request.url, { method: request.method }) : request);
    if (analysis && response.status === 200 && (response.headers.get("content-type") || "").includes("text/html")) {
      response = await livePage(response, { searchParams: url.searchParams, referer: request.headers.get("referer"), now: new Date() });
    }
    if (isHtmlPageView(request, response)) {
      const referrer = refererOrigin(request.headers.get("referer"), url.origin);
      try {
        writeSiteMetric(env, { path: url.pathname, referrer, ...readUtm(url.searchParams), country });
      } catch {
        // Serving the page takes priority over recording the metric.
      }
    } else if (isStylesheetLoad(request, response, url.pathname)) {
      // The same six fields, told apart by `path` alone (no flag field). The stylesheet's
      // own query is never read, so its UTM fields are always empty, and its referrer is
      // nearly always our own page, which refererOrigin already reduces to "".
      try {
        writeSiteMetric(env, {
          path: stylesheetMetricPath(url.pathname),
          referrer: refererOrigin(request.headers.get("referer"), url.origin),
          utm_source: "",
          utm_medium: "",
          utm_campaign: "",
          country,
        });
      } catch {
        // Serving the stylesheet takes priority over recording the metric.
      }
    } else if (isCountedScriptLoad(request, response, url.pathname)) {
      // The same six fields again. The path is one of the two listed ones, matched whole; the query is not read.
      try {
        writeSiteMetric(env, {
          path: url.pathname,
          referrer: refererOrigin(request.headers.get("referer"), url.origin),
          utm_source: "",
          utm_medium: "",
          utm_campaign: "",
          country,
        });
      } catch {
        // Serving the file takes priority over recording the metric.
      }
    }
    return withCsp(response);
  },
};
