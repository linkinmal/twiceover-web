/**
 * content-rules — the content gate's rules as pure functions, so they can be mutation-tested
 * (consult 0811: a gate whose only proof is "the current build passes" is unfalsifiable by the gate
 * itself). `check-content.mjs` is the thin walker over `dist/` that calls them.
 *
 * The compliance rules (AC3 banned terms, AC4 disclaimer, the in-app link set) moved here unchanged.
 * Added for the blog (ADR 1090 Decisions 9 and 11, Security consults 1089 and 1091):
 *
 *   - Banned-term scan: a post body leaves it, by exact route and only when its slug is a file in the
 *     content folder; it takes a phrase floor instead, run on rendered, normalized text. The blog
 *     index and topic pages (exemption B) keep the full scan after the exact post titles and
 *     descriptions are subtracted, and take the floor too. Every other page, and every other page under
 *     `blog/` (games, tools), keeps the full scan. The disclaimer check stays on every page.
 *   - Markup rules on every blog page: no inline script (JSON-LD data excepted), no handler, no
 *     iframe/object/embed/base/meta refresh, scripts only from the list derived from the client files, root-relative images,
 *     https or root-relative links, `rel="noopener noreferrer"` on external ones, `/go/try` links with
 *     only the pinned keys, and `<form>` only the pinned door on a post.
 *
 * The phrase floor is a floor, not the check: Growth's rails read is the check (ADR 1090 Decision 9).
 *
 *   - Charge sentences: a built page that states what a plan charges says "plus any applicable sales tax" (ADR 0453).
 */
import { gzipSync } from "node:zlib";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";
import { BANNED, normalize } from "./banned-terms.mjs";
import { isValidSlug } from "../src/blog/publish.mjs";
import { isRootRelative } from "../src/blog/url.mjs";
import { BADGE_MARKER, STORE_BADGE_CREDIT } from "../src/app-launch.mjs";
import { DATA_CREDIT, DATA_CREDIT_URL } from "../src/data-credit.mjs";

export { BANNED, normalize };

// ---------------------------------------------------------------------------------------------
// Compliance rules (unchanged from the pre-blog gate)
// ---------------------------------------------------------------------------------------------

export const IN_APP_PAGES = [
  "in-app/terms/index.html",
  "in-app/privacy/index.html",
  "in-app/cookies/index.html",
];

// The closed set an in-app page may link to. Everything else — "/", "/pricing", "/go/*",
// "/refunds", any other absolute URL — fails. The one outside address is the data credit's,
// matched whole (stock-analyst-platform#4675): it leads to none of our plans or sign-up.
const IN_APP_HREF_ALLOWED = /^(?:#[\w-]*|mailto:[^"\s]+|\/in-app\/(?:terms|privacy|cookies)(?:#[\w-]*)?)$/;

export function hrefsOf(html) {
  return [...html.matchAll(/<a\b[^>]*?\bhref="([^"]*)"/gi)].map((m) => m[1]);
}

export function disallowedInAppHrefs(html) {
  return hrefsOf(html).filter((href) => href !== DATA_CREDIT_URL && !IN_APP_HREF_ALLOWED.test(href));
}

// Documented exceptions, verbatim from the signed copy sources. Negations and
// non-trading boilerplate only — never an actual directive.
export const ALLOWED = [
  // Home v3.4 (stock-analyst-platform#3829; homepage-3818-v3-2026-09-23.html, ADR 0991, copy from
  // consult 0987), "What TwiceOver is not" — negation. Replaces the v2 "no recommendations, no
  // trading signals…" entry, whose sentence the redesign retired.
  "twiceover gives no recommendations or trading signals, never scores or rates a stock, and never tells you to buy or sell",
  // Home v3.4, FAQ "What is TwiceOver, exactly?" — negation. (The v2 "What you see" entry went with
  // its section.)
  "it is not a registered investment adviser or broker-dealer, and it never tells you to buy or sell",
  // Your Portfolio explainer (stock-analyst-platform#3829; explainer-pages-3818-2026-09-24.html,
  // ADR 0993, Growth copy): the product's own disclaimer, drawn inside its picture — negation.
  "informational, not investment advice. you decide.",
  // …the position picture's open-order line: an order TYPE naming the reader's own existing
  // order, not a directive.
  "open order: gtc buy-to-close 3 oct 16 50 c",
  // …the rules example: a hypothetical about the reader's own past trade, not a directive.
  "example: say you sell an exmp covered call for",
  // Hero deck v2.51/v2.52 (stock-analyst-platform#4411, #4422; hero-deck-cards-v5-4410-2026-10-18.html),
  // Insiders card: a count of past officer and director filings (twelve sales, one purchase), not a
  // directive. v2.52 joins the two halves with " · " (the phone width drops the second).
  "12 sells · 1 buy · officers and directors",
  // ToS "Nature of the service" insert (PM, compliance-load-bearing) — negation.
  "nothing it produces is investment advice, a recommendation, a solicitation, or a suitability determination",
  "not a registered investment adviser, broker-dealer, or financial planner",
  // Privacy PM clause — negation (data sale, not trading).
  "we do not sell or rent personal data",
  // GetTerms Privacy, Security section — security caveat, not investment advice.
  "we advise that no method of electronic transmission or storage is 100% secure",
  // GetTerms boilerplate "you should" instances — browser/policy mechanics, not
  // trading directives (privacy intro, cookie policy ×2).
  "you should read their posted privacy policy information",
  "you should instruct your browser to refuse cookies",
  "you should check the date of this cookie policy",
];

/** Rendered text of an HTML document (script/style dropped, tags stripped, entities decoded). */
export function textOf(html) {
  return normalize(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<[^>]+>/g, " ")
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&#39;|&apos;/g, "'")
      .replace(/&nbsp;/g, " "),
  );
}

// ---------------------------------------------------------------------------------------------
// Blog: which page is which
// ---------------------------------------------------------------------------------------------

/** A playable's slug, and so its directory name and its bundle's name: lowercase words joined by single hyphens. */
export const PLAYABLE_SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** The one shape a blog bundle's address may take (ADR 1127 Decision 4). */
export const BLOG_SCRIPT_PATTERN = /^\/js\/blog-[a-z0-9]+(?:-[a-z0-9]+)*\.js$/;

/** The blog search's one bundle and the data module it imports (ADR 1197). Neither is a playable's. */
export const SEARCH_SCRIPT = "/js/blog-search.js";
export const SEARCH_DATA = "/js/blog-search-index.js";
/** Playable slugs that would be built over the search's two files. */
const RESERVED_PLAYABLE_SLUGS = ["search", "search-index"];

/**
 * Scripts a playable page may load, derived from the client files: `src/playables/<slug>/client.mjs` is built to
 * `/js/blog-<slug>.js` by scripts/build-blog-scripts.mjs (ADR 1127 Decision 4). Only a directory listing is read, no
 * file under src/playables is imported, so the verify job (which must not reach it, ci/pipeline.test.mjs) can call
 * this on its fresh checkout. Fails on anything in the folder that is not a slug directory or the shared `_kit`.
 * A post cannot add a script.
 */
export function deriveBlogScripts(playablesDir = fileURLToPath(new URL("../src/playables", import.meta.url))) {
  const urls = [];
  for (const entry of readdirSync(playablesDir, { withFileTypes: true })) {
    if (entry.name.startsWith(".")) continue; // .DS_Store and the like: never a playable, never shipped
    if (entry.isDirectory() && entry.name === "_kit") continue;
    if (!entry.isDirectory() || !PLAYABLE_SLUG.test(entry.name)) {
      throw new Error(`src/playables/${entry.name}: a playable is a directory named by its slug (lowercase words joined by hyphens) — this name is outside the slug pattern`);
    }
    if (RESERVED_PLAYABLE_SLUGS.includes(entry.name)) throw new Error(`src/playables/${entry.name}: the slug is reserved for the blog search (ADR 1197)`);
    if (readdirSync(join(playablesDir, entry.name)).includes("client.mjs")) urls.push(`/js/blog-${entry.name}.js`);
  }
  return Object.freeze(urls.sort());
}

export const BLOG_SCRIPTS = deriveBlogScripts();

/** The phrases a post may not contain: a floor, not the check (ADR 1090 Decision 9, 11). */
export const PHRASE_FLOOR = Object.freeze([
  "buy now",
  "sell now",
  "strong buy",
  "close your calls",
  "you should",
  "we recommend",
  "you must",
  "you need to",
  "i recommend",
  "we advise",
  "our pick",
  "go long",
  "go short",
]);

const LIST_ROUTES = [
  /^blog\/index\.html$/,
  /^blog\/topic\/[a-z0-9-]+\/index\.html$/,
  /^blog\/topic\/[a-z0-9-]+\/page\/\d+\/index\.html$/,
  /^blog\/page\/\d+\/index\.html$/,
];

/**
 * @param {string} rel a built page's path under dist/
 * @param {string[]} postSlugs the slugs that are files in the content folder
 * @returns {'post'|'list'|'blog'|'other'}
 *   post — a post page; list — the index, a topic page or a pagination page; blog — any other page
 *   under blog/ (a game, a tool, an unknown route); other — everything else.
 */
export function pageKind(rel, postSlugs) {
  if (!rel.startsWith("blog/")) return "other";
  if (LIST_ROUTES.some((re) => re.test(rel))) return "list";
  const m = /^blog\/([^/]+)\/index\.html$/.exec(rel);
  if (m && postSlugs.includes(m[1]) && isValidSlug(m[1])) return "post";
  return "blog";
}

// ---------------------------------------------------------------------------------------------
// Blog: rendered, normalized text
// ---------------------------------------------------------------------------------------------

// A list page subtracts a post's exact title or description before its full scan. A string this short
// could be one banned word, which would then pass across the whole page, so a short one is not subtracted.
const MIN_SUBTRACT = 20;
const INVISIBLE = /[\u00AD\u200B-\u200D\u2060\uFEFF]/g;
const TEXT_ATTRS = ["alt", "aria-label", "title"];

/** Lower-case, invisible characters gone, every kind of space one space, quotes straight. */
export function normalizeBlog(s) {
  return normalize(s.replace(INVISIBLE, "")).toLowerCase();
}

const parse = (html) => new JSDOM(html).window.document;

// Elements a reader sees as separate lines or cells. Their text must not run into a neighbour's
// ("a headline" + "buy now" must not read "headlinebuy now"); inline elements (<b>, <a>, <span>) must
// NOT add a space, or "bu<b>y</b> now" would stop reading as "buy now".
const BLOCK = new Set(
  "address article aside blockquote body br caption dd details div dl dt fieldset figcaption figure footer form h1 h2 h3 h4 h5 h6 header hgroup hr li main nav ol option p pre section summary table tbody td tfoot th thead title tr ul".split(" "),
);

/**
 * What a reader sees (`visibleOnly`), or also what a screen reader and a search result show:
 * alt/aria-label/title and meta text. The disclaimer must be visible; the phrase floor reads it all.
 */
function blogText(doc, visibleOnly = false) {
  const clone = doc.documentElement.cloneNode(true);
  for (const el of clone.querySelectorAll("script, style")) el.remove();
  for (const el of clone.querySelectorAll("*")) {
    if (!BLOCK.has(el.tagName.toLowerCase())) continue;
    el.before(" ");
    el.after(" ");
  }
  const parts = [clone.textContent];
  if (visibleOnly) return normalizeBlog(parts.join(" "));
  for (const el of clone.querySelectorAll("*")) for (const a of TEXT_ATTRS) if (el.hasAttribute(a)) parts.push(el.getAttribute(a));
  for (const m of clone.querySelectorAll("meta[content]")) {
    const key = (m.getAttribute("name") || m.getAttribute("property") || "").toLowerCase();
    if (key === "description" || key.startsWith("og:") || key.startsWith("twitter:")) parts.push(m.getAttribute("content"));
  }
  return normalizeBlog(parts.join(" "));
}

/** The exact strings a list page prints for a post: its heading, description and page title. */
export function postStrings(html) {
  const doc = parse(html);
  const out = [doc.querySelector("h1")?.textContent, doc.querySelector('meta[name="description"]')?.getAttribute("content"), doc.querySelector("title")?.textContent];
  return out.map((s) => (s ?? "").trim()).filter(Boolean);
}

// ---------------------------------------------------------------------------------------------
// Blog: markup rules and the door form
// ---------------------------------------------------------------------------------------------

const SITE = "https://twiceover.io";
const isSafeHref = (v) => /^https:\/\/[^\s\\]+$/.test(v) || /^#[^\s\\]*$/.test(v) || isRootRelative(v);
const isSiteLink = (v) => isRootRelative(v) || v.startsWith(SITE + "/");
const UTM_SMALL = /^[a-z0-9-]{1,32}$/;
const UTM_CAMPAIGN = /^[a-z0-9-]{1,64}$/;
const UTM_KEYS = ["utm_source", "utm_medium", "utm_campaign"];
const FORM_ATTRS = ["formaction", "formmethod", "formtarget", "formenctype", "formnovalidate"];

function goTryQueryOk(href) {
  const u = new URL(href, "https://twiceover.io");
  if (u.pathname.replace(/\/+$/, "") !== "/go/try") return true;
  const keys = [...u.searchParams.keys()];
  if (keys.length === 0) return true;
  if (keys.length !== 3 || !UTM_KEYS.every((k) => keys.includes(k))) return false;
  return UTM_SMALL.test(u.searchParams.get("utm_source")) && UTM_SMALL.test(u.searchParams.get("utm_medium")) && UTM_CAMPAIGN.test(u.searchParams.get("utm_campaign"));
}

/** @returns {string[]} what is wrong with the pinned door form of a post (empty when it is exactly right). */
function doorProblems(form, slug) {
  const bad = [];
  if ((form.getAttribute("method") ?? "").toLowerCase() !== "get") bad.push('method is not "get"');
  if (form.getAttribute("action") !== "/go/try") bad.push('action is not "/go/try"');
  for (const a of ["target", "enctype"]) if (form.hasAttribute(a)) bad.push(`form has ${a}`);
  const controls = [...form.querySelectorAll("input, textarea, select, button, object, output, fieldset, datalist, keygen")];
  const inputs = controls.filter((c) => c.tagName === "INPUT");
  const buttons = controls.filter((c) => c.tagName === "BUTTON");
  const other = controls.filter((c) => c.tagName !== "INPUT" && c.tagName !== "BUTTON");
  if (other.length) bad.push(`form has a ${other[0].tagName.toLowerCase()}`);
  const names = inputs.map((i) => i.getAttribute("name"));
  const want = ["ticker", ...UTM_KEYS];
  if (inputs.length !== 4 || want.some((n) => names.filter((x) => x === n).length !== 1)) bad.push("inputs are not exactly ticker, utm_source, utm_medium, utm_campaign");
  const get = (n) => inputs.find((i) => i.getAttribute("name") === n);
  if (get("ticker") && get("ticker").getAttribute("type") !== "text") bad.push("ticker is not a text input");
  for (const k of UTM_KEYS) if (get(k) && get(k).getAttribute("type") !== "hidden") bad.push(`${k} is not hidden`);
  if (get("utm_source") && !UTM_SMALL.test(get("utm_source").getAttribute("value") ?? "")) bad.push("utm_source is not a short literal");
  if (get("utm_medium") && !UTM_SMALL.test(get("utm_medium").getAttribute("value") ?? "")) bad.push("utm_medium is not a short literal");
  if (get("utm_campaign") && get("utm_campaign").getAttribute("value") !== slug) bad.push("utm_campaign is not the page's own slug");
  if (buttons.length > 1) bad.push("more than one button");
  for (const b of buttons) {
    if (b.hasAttribute("name")) bad.push("the button has a name");
    if ((b.getAttribute("type") ?? "submit") !== "submit") bad.push("the button is not a plain submit");
  }
  for (const el of [form, ...form.querySelectorAll("*")]) for (const a of FORM_ATTRS) if (el.hasAttribute(a)) bad.push(`${a} on a form control`);
  return bad;
}

function markupFailures(doc, rel, kind, slug, allowedScripts) {
  const out = [];
  const add = (msg) => out.push(`[BLOG-MARKUP] ${rel}: ${msg}`);
  // The template emits exactly one structured-data block per page (ADR 1090 Amendment 1); a second is not its.
  const ldBlocks = [...doc.querySelectorAll("script")].filter((s) => s.getAttribute("src") === null && (s.getAttribute("type") ?? "").toLowerCase() === "application/ld+json");
  if (ldBlocks.length > 1) add(`${ldBlocks.length} JSON-LD blocks (the template emits one)`);
  for (const s of doc.querySelectorAll("script")) {
    const src = s.getAttribute("src");
    if (src === null) {
      if ((s.getAttribute("type") ?? "").toLowerCase() !== "application/ld+json") add("inline script");
      else {
        try {
          JSON.parse(s.textContent);
        } catch {
          add("JSON-LD block is not valid JSON");
        }
      }
    } else if (src !== SEARCH_SCRIPT && !allowedScripts.includes(src)) add(`script src "${src}" is not a bundle derived from a src/playables/<slug>/client.mjs`);
  }
  for (const el of doc.querySelectorAll("*")) {
    const handler = el.getAttributeNames().find((n) => n.startsWith("on"));
    if (handler) add(`inline handler ${handler}`);
  }
  for (const tag of ["iframe", "object", "embed", "base"]) if (doc.querySelector(tag)) add(`<${tag}> is not allowed`);
  if ([...doc.querySelectorAll("meta[http-equiv]")].some((m) => m.getAttribute("http-equiv").toLowerCase() === "refresh")) add("meta refresh");
  for (const el of doc.querySelectorAll("img[src], source[src]")) {
    if (!isRootRelative(el.getAttribute("src"))) add(`image src "${el.getAttribute("src")}" is not root-relative`);
  }
  for (const el of doc.querySelectorAll("img[srcset], source[srcset]")) {
    for (const cand of el.getAttribute("srcset").split(",")) {
      const url = cand.trim().split(/\s+/)[0];
      if (url && !isRootRelative(url)) add(`srcset url "${url}" is not root-relative`);
    }
  }
  for (const el of doc.querySelectorAll("a[href], link[href]")) {
    const href = el.getAttribute("href");
    if (!isSafeHref(href) || (el.tagName === "LINK" && !isSiteLink(href))) {
      add(`href "${href}" is not ${el.tagName === "LINK" ? "root-relative or on this site" : "https, root-relative or a fragment"}`);
      continue;
    }
    if (el.tagName === "A" && href.startsWith("https://")) {
      const rel2 = (el.getAttribute("rel") ?? "").toLowerCase().split(/\s+/);
      if (!rel2.includes("noopener") || !rel2.includes("noreferrer")) add(`external link "${href}" lacks rel="noopener noreferrer"`);
    }
    if (!goTryQueryOk(href)) add(`/go/try link "${href}" carries more than the pinned keys`);
  }
  return out;
}

/** A tool page's address, and the literals its door carries (src/blog/door.mjs TOOL_DOOR_UTM; lab line 25). */
const TOOL_PAGE = /^blog\/tools\/([a-z0-9]+(?:-[a-z0-9]+)*)\/index\.html$/;
const TOOL_DOOR = Object.freeze({ source: "blog", medium: "tool" });

/**
 * A tool page's door stands apart from the tool (Security on #3046, 16 Dec): it sits inside no element carrying a
 * data- attribute (the roots a tool's script queries and rewrites), and no id or name of the door is also used by a
 * control outside it.
 * @returns {string[]}
 */
export function toolDoorIsolation(doc, form) {
  const bad = [];
  for (let el = form.parentElement; el; el = el.parentElement) {
    if (el.tagName === "ARTICLE") bad.push("the door sits inside the tool's article");
    // The blog frame's own wrapper (`#blog[data-shell]`, BlogBase.astro) holds every page and is no tool's root.
    const data = el.getAttributeNames().find((n) => n.startsWith("data-") && !(n === "data-shell" && el.id === "blog"));
    if (data) bad.push(`the door sits inside an element with ${data}, a tool's root`);
  }
  const inside = new Set(form.querySelectorAll("*"));
  inside.add(form);
  const doorIds = new Set([...inside].map((e) => e.getAttribute("id")).filter(Boolean));
  const doorNames = new Set([...inside].map((e) => e.getAttribute("name")).filter(Boolean));
  for (const el of doc.querySelectorAll("[id], [name]")) {
    if (inside.has(el)) continue;
    if (doorIds.has(el.getAttribute("id"))) bad.push(`id "${el.getAttribute("id")}" is used by the door and outside it`);
    if (doorNames.has(el.getAttribute("name"))) bad.push(`name "${el.getAttribute("name")}" is used by the door and outside it`);
  }
  return bad;
}

/**
 * What a tool page's bundle may not contain, now that the page carries the door (Security on #3046, 16 Dec): nothing
 * that talks to the network, navigates, stores, evaluates code or touches a form. Scanned on the built bundle, shared
 * kit included. Word boundaries keep `format` or `allocation` from counting.
 */
export const BUNDLE_FORBIDDEN = Object.freeze([
  /\bfetch\b/, /\bXMLHttpRequest\b/, /\bsendBeacon\b/, /\bWebSocket\b/, /\bEventSource\b/, /\blocation\b/,
  /\bwindow\.open\b/, /\bdocument\.cookie\b/, /\blocalStorage\b/, /\bsessionStorage\b/, /\beval\(/, /\bnew Function\b/,
  /\bimport\(/, /go\/try/, /utm_/, /ticker/i, /<form/i, /\.submit\b/, /\brequestSubmit\b/, /\.action\b/,
]);

/** @param {{url:string, js:string}[]} bundles the built /js/blog-<slug>.js of every tool page @returns {string[]} */
export function toolBundleFailures(bundles) {
  const out = [];
  for (const { url, js } of bundles) for (const re of BUNDLE_FORBIDDEN) if (re.test(js)) out.push(`[BLOG-DOOR] ${url}: a tool bundle on a page with the door contains ${re}`);
  return out;
}

// ---------------------------------------------------------------------------------------------
// The blog search (ADR 1197): its bundle, its data module, and what a reader downloads for them
// ---------------------------------------------------------------------------------------------

// The search bundle holds what a tool bundle may not in two places only: the data module's import, and the one link
// function's address. Those three rules are checked on their own below; every other tool rule applies unchanged.
const SEARCH_EXCUSED = new Set(["\\bimport\\(", "go\\/try", "utm_", "ticker"]);
const SEARCH_FORBIDDEN = Object.freeze([
  ...BUNDLE_FORBIDDEN.filter((re) => !SEARCH_EXCUSED.has(re.source)),
  /innerHTML/, /outerHTML/, /insertAdjacentHTML/, /document\.write/, /\bsrcdoc\b/, /javascript:/i,
  /setAttribute\(\s*["'`]on/i, /\.on[a-z]+\s*=(?!=)/,
]);
// The bundle is built with whitespace minified (Decision 8), so the pin compares with all whitespace squashed out of
// both sides by the one function below. Every ban runs on the raw bundle (Security's conditions on #4725).
const squash = (s) => s.replace(/\s+/g, "");
const LINK_LITERALS = ["function analysisHref(symbol, hasPost) {", "new URLSearchParams(", '["ticker", symbol], ["utm_source", "blog"], ["utm_medium", "search"], ["utm_campaign", hasPost ? "has-post" : "no-post"]', "`/go/try?${"].map(squash);

/** The span of `function analysisHref(...) {...}` in the raw bundle, its end found by brace matching. */
function linkSpans(js) {
  return [...js.matchAll(/function\s+analysisHref\s*\(/g)].map(({ index }) => {
    const open = js.indexOf("{", index);
    let depth = 0;
    for (let i = open; open > -1 && i < js.length; i++) {
      if (js[i] === "{") depth++;
      else if (js[i] === "}" && --depth === 0) return [index, i + 1];
    }
    return [index, js.length];
  });
}
const DATA_IMPORT = `import("${SEARCH_DATA}")`;

/** @param {string} js the built /js/blog-search.js @returns {string[]} */
export function searchBundleFailures(js) {
  const out = [];
  const bad = (msg) => out.push(`[BLOG-SEARCH] ${SEARCH_SCRIPT}: ${msg}`);
  for (const re of SEARCH_FORBIDDEN) if (re.test(js)) bad(`contains ${re}`);
  if ((js.match(/\bimport\s*\(/g) ?? []).length !== 1 || !js.includes(DATA_IMPORT)) bad(`must import one thing, as ${DATA_IMPORT}`);
  if ((js.match(/\.click\(/g) ?? []).length !== 1) bad("must press a link in exactly one place (Enter on the selected suggestion)");
  const spans = linkSpans(js);
  if (spans.length !== 1) bad(`must build the analysis address in exactly one function, analysisHref (found ${spans.length})`);
  else {
    const [from, to] = spans[0];
    const link = squash(js.slice(from, to));
    for (const literal of LINK_LITERALS) if (!link.includes(literal)) bad(`analysisHref must hold ${literal}`);
    if ((js.match(/go\/try/g) ?? []).length !== 1) bad("must construct the analysis link exactly once");
    const rest = js.slice(0, from) + js.slice(to);
    for (const re of [/go\/try/, /utm_/, /ticker/i]) if (re.test(rest)) bad(`contains ${re} outside analysisHref`);
  }
  return out;
}

/**
 * The search box, per instance (ADR 1197 Decision 7): at most the bar's, and on a post, game or tool page a second at
 * its end. That every blog page carries the box is the script gate's (it loads the bundle exactly once). Each is hidden until the bundle mounts it, holds one search input with no name, sits in
 * no form, and its ids are its own on the page, never the door's.
 * @param {Document} doc @param {string} rel @param {boolean} endAllowed whether the page may carry the second box
 */
export function searchBoxFailures(doc, rel, endAllowed) {
  const out = [];
  const bad = (msg) => out.push(`[BLOG-SEARCH] ${rel}: ${msg}`);
  const boxes = [...doc.querySelectorAll("[data-search]")];
  const ends = boxes.filter((b) => b.hasAttribute("data-end"));
  if (boxes.length - ends.length > 1) bad(`carries ${boxes.length - ends.length} bar search boxes`);
  if (ends.length > (endAllowed ? 1 : 0)) bad(`carries ${ends.length} end-of-page search boxes; only a post, game or tool page may carry one`);
  for (const box of boxes) {
    const inputs = box.querySelectorAll("input");
    const input = inputs[0];
    if (!box.hasAttribute("hidden")) bad("a search box must be hidden until its script shows it");
    if (inputs.length !== 1 || input.getAttribute("type") !== "search") bad("a search box must hold one input, of type search");
    else {
      if (input.hasAttribute("name")) bad("a search input must have no name, so nothing typed can be sent");
      if (input.closest("form") || box.closest("form")) bad("a search box must sit in no form");
      for (const el of [box, ...box.querySelectorAll("[id]")]) {
        const id = el.getAttribute("id");
        if (id && doc.querySelectorAll(`[id="${id}"]`).length !== 1) bad(`id "${id}" is not unique on the page`);
      }
      if (!input.id) bad("a search input must have an id for its label");
    }
  }
  return out;
}

/** The object in the data module, or null when the file is anything but `export default <JSON>;`. */
export function readSearchData(text) {
  const m = /^export default (\{[\s\S]*\});\s*$/.exec(text ?? "");
  if (!m) return null;
  try {
    return JSON.parse(m[1]);
  } catch {
    return null;
  }
}

const ROW_KEYS = "c,d,k,m,s,t,u";
const SEARCH_DATA_KEYS = "aliases,pages,posts,symbols,words";

/** The site pages search may offer, all built by this site (ADR 1197 Decision 7). Never widened to make a row pass. */
export const SITE_PAGE_PATHS = Object.freeze(["/how-our-analysis-works", "/pricing", "/app", "/your-portfolio"]);
const SITE_PAGE_URL = /^\/(how-our-analysis-works|pricing|app|your-portfolio)\?utm_source=blog&utm_medium=search(#s-[a-z0-9-]+)?$/;

/** @param {unknown} pages the data module's `pages` @param {(path: string) => string | null} readPage @returns {string[]} */
export function sitePageFailures(pages, readPage) {
  if (!Array.isArray(pages)) return ["`pages` must be a list"];
  const out = [];
  if (pages.length > 8) out.push(`${pages.length} site pages, over 8`);
  for (const p of pages) {
    if (!p || Object.keys(p).sort().join() !== "t,u,w" || !isText(p.u) || !isText(p.t) || !Array.isArray(p.w) || !p.w.every(isText)) {
      out.push(`a site page row has another shape: ${JSON.stringify(p).slice(0, 120)}`);
      continue;
    }
    const m = SITE_PAGE_URL.exec(p.u);
    if (!m || !SITE_PAGE_PATHS.includes(`/${m[1]}`)) {
      out.push(`site page "${p.u}" is not one of ${SITE_PAGE_PATHS.join(", ")} with the search tag`);
      continue;
    }
    const html = readPage(`/${m[1]}`);
    if (html === null) out.push(`site page /${m[1]} is not built`);
    else if (m[2] && !new RegExp(`\\sid=["']?${m[2].slice(1)}["'\\s>]`).test(html)) out.push(`site page /${m[1]} has no id ${m[2].slice(1)}`);
    // A label is shown, so it meets the scan built text gets.
    const label = normalizeBlog(p.t);
    for (const phrase of PHRASE_FLOOR) if (new RegExp(`\\b${phrase}\\b`).test(label)) out.push(`site page label "${p.t}" holds "${phrase}"`);
    for (const re of BANNED) if (new RegExp(re.source).test(label)) out.push(`site page label "${p.t}" holds a banned term`);
  }
  return out;
}
const isText = (v) => typeof v === "string";

/**
 * The data module is data, and its rows are the built post and playable pages: a future post has no page, so it can
 * have no row either.
 * Its other keys are the matcher's lists, and `pages`, the few site pages search offers (ADR 1197 Decision 7, with
 * Security's conditions on #4725): each address is one of four fixed paths with the fixed tag, the page is built and
 * holds the anchor, a label passes the phrase scan built text gets, and there are at most 8.
 * @param {string} text dist/js/blog-search-index.js
 * @param {string[]} pageUrls the address of every built post, game and tool page
 * @param {(path: string) => string | null} readPage the built HTML of a site path, or null
 */
export function searchDataFailures(text, pageUrls, readPage = () => null) {
  const out = [];
  const bad = (msg) => out.push(`[BLOG-SEARCH] ${SEARCH_DATA}: ${msg}`);
  const data = readSearchData(text);
  if (!data) return bad("must be `export default ` followed by JSON and `;`, and nothing else"), out;
  if (Object.keys(data).sort().join() !== SEARCH_DATA_KEYS || !Array.isArray(data.posts) || !Array.isArray(data.symbols)) return bad(`must hold ${SEARCH_DATA_KEYS}, and nothing else`), out;
  const words = data.words;
  if (!words || Object.keys(words).sort().join() !== "cue,everyday,plain,stop,topic" || !Object.values(words).every((l) => Array.isArray(l) && l.every((w) => isText(w) && /^[\p{Ll}\p{N}]+$/u.test(w)))) bad("`words` must be the stop, plain, everyday, cue and topic lists of single lower-case words");
  const symbols = new Set(data.symbols.map((e) => e?.[0]));
  if (!Array.isArray(data.aliases) || data.aliases.length > 60) bad("`aliases` must be a list of at most 60");
  else for (const a of data.aliases) if (!Array.isArray(a) || a.length !== 2 || !a.every(isText) || !/^[A-Z]{1,6}$/.test(a[1]) || !symbols.has(a[1]) || /[<>]/.test(a[0])) bad(`alias ${JSON.stringify(a)} must be [name, a listed symbol]`);
  out.push(...sitePageFailures(data.pages, readPage).map((m) => `[BLOG-SEARCH] ${SEARCH_DATA}: ${m}`));
  if (!data.symbols.every((e) => Array.isArray(e) && e.length === 2 && e.every(isText))) bad("every symbol must be a [symbol, name] pair of strings");
  for (const row of data.posts) {
    const shaped = row && Object.keys(row).sort().join() === ROW_KEYS && [row.u, row.t, row.d, row.k, row.c, row.m].every(isText) && Array.isArray(row.s) && row.s.every(isText);
    if (!shaped) bad(`a row has another shape: ${JSON.stringify(row).slice(0, 120)}`);
    else if (!/^\/blog\/[a-z0-9/-]+$/.test(row.u)) bad(`row address "${row.u}" is not a blog path`);
  }
  const rows = new Set(data.posts.map((r) => r?.u));
  if (rows.size !== data.posts.length) bad("two rows share an address");
  for (const u of pageUrls) if (!rows.has(u)) bad(`${u} has a page and no row, so no reader can find it`);
  for (const u of rows) if (!pageUrls.includes(u)) bad(`row ${u} has no built page`);
  return out;
}

/** What the search may cost a reader, gzipped (ADR 1197 Decision 8). */
export const SEARCH_BUDGETS = Object.freeze({ bundle: 7 * 1024, data: 170 * 1024, posts: 40 * 1024 });

/** @returns {string[]} @param {{bundle:string, data:string}} files the two built files */
export function searchWeightFailures({ bundle, data }) {
  const size = (s) => gzipSync(s).length;
  const measured = { bundle: size(bundle), data: size(data), posts: size(JSON.stringify(readSearchData(data)?.posts ?? [])) };
  return Object.entries(SEARCH_BUDGETS)
    .filter(([part, limit]) => measured[part] > limit)
    .map(([part, limit]) => `[BLOG-SEARCH] the search ${part} is ${measured[part]} bytes gzipped, over its ${limit} byte budget`);
}

/** Door literals on a post page, or null when it has no door. */
function doorOf(doc) {
  const form = doc.querySelector("form");
  if (!form) return null;
  const v = (n) => form.querySelector(`input[name="${n}"]`)?.getAttribute("value") ?? null;
  return { source: v("utm_source"), medium: v("utm_medium") };
}

/**
 * Source and medium are one literal across every post (consult 1089).
 * @param {{rel:string, html:string}[]} pages
 * @param {string[]} postSlugs
 */
export function crossPageFailures(pages, postSlugs) {
  const doors = pages
    .filter((p) => pageKind(p.rel, postSlugs) === "post")
    .map((p) => ({ rel: p.rel, door: doorOf(parse(p.html)) }))
    .filter((d) => d.door);
  if (doors.length < 2) return [];
  const first = doors[0].door;
  return doors
    .slice(1)
    .filter((d) => d.door.source !== first.source || d.door.medium !== first.medium)
    .map((d) => `[BLOG-DOOR] ${d.rel}: utm_source/utm_medium differ from ${doors[0].rel} — they must be one literal on every post`);
}

// ---------------------------------------------------------------------------------------------
// One page
// ---------------------------------------------------------------------------------------------

/** A built post's own title: its h1, read directly, never by position among the strings postStrings returns. */
export function postHeading(html) {
  return parse(html).querySelector("h1")?.textContent.trim() ?? "";
}

// ---------------------------------------------------------------------------------------------
// The home page's "From the blog" strip (ADR 1090 Amendment 3)
// ---------------------------------------------------------------------------------------------

const HOME = "index.html";
const TITLE_MARKER = "[data-post-title]";

/** How many elements on this page carry the post-title marker: the control that the exemption is not blind. */
export function markedTitleCount(html) {
  return parse(html).querySelectorAll(TITLE_MARKER).length;
}

/**
 * The home page's visible text for the banned-term scan, with each valid post title taken out. A marked element is
 * valid only if its whole text equals a title in the post files and it holds no child element; any other marked
 * element stays in the scan, so the marker cannot hide other copy. Removing the element, not replacing a string,
 * keeps the same words elsewhere on the page in the scan, and needs no length floor.
 */
function homeTextWithoutTitles(html, postTitles) {
  const titles = new Set(postTitles.map(normalizeBlog));
  const doc = parse(html);
  for (const el of doc.querySelectorAll(TITLE_MARKER)) {
    if (el.children.length === 0 && titles.has(normalizeBlog(el.textContent))) el.remove();
  }
  return textOf(doc.documentElement.outerHTML).toLowerCase();
}

/**
 * Every rule that applies to one built page.
 * @param {{rel:string, html:string, disclaimer:string, postSlugs?:string[], listStrings?:string[], allowedScripts?:readonly string[]}} p
 * @returns {string[]} failures, empty when the page passes
 */
export function scanPage({ rel, html, disclaimer, postSlugs = [], listStrings = [], postTitles = [], allowedScripts = BLOG_SCRIPTS, cleared = [] }) {
  const failures = [];
  const kind = pageKind(rel, postSlugs);
  const isBlog = kind !== "other";
  const doc = isBlog ? parse(html) : null;
  const text = isBlog ? blogText(doc) : textOf(html).toLowerCase();
  const disc = isBlog ? normalizeBlog(disclaimer) : disclaimer.toLowerCase();

  if (IN_APP_PAGES.includes(rel)) {
    for (const href of disallowedInAppHrefs(html)) {
      failures.push(`[IN-APP] ${rel}: links to "${href}" — only its own anchors, mailto:, /in-app/* pages and the data credit`);
    }
    if (!/<meta name="robots" content="noindex"/.test(html)) {
      failures.push(`[IN-APP] ${rel}: missing <meta name="robots" content="noindex">`);
    }
  }

  // AC4 — disclaimer verbatim on every page.
  const visible = isBlog ? blogText(doc, true) : text;
  if (!visible.includes(disc)) failures.push(`[AC4] ${rel}: shared disclaimer missing or altered`);

  // The home page's strip titles leave the bare-word scan below, not the phrase floor above (Amendment 3).
  let scrubbed = (rel === HOME ? homeTextWithoutTitles(html, postTitles) : text).replaceAll(disc, " ");
  // The phrase floor reads what a reader, a screen reader and a search result see, with the same normalization a post
  // gets: on the home page too, so an entity or an invisible character cannot hide a phrase (Amendment 3, consult 1126).
  const phraseText = rel === HOME ? blogText(parse(html)).replaceAll(normalizeBlog(disclaimer), " ") : text.replaceAll(disc, " ");

  if (kind === "post" || kind === "list" || rel === HOME) {
    for (const p of PHRASE_FLOOR) {
      for (const m of phraseText.matchAll(new RegExp(`\\b${p}\\b`, "g"))) {
        const ctx = phraseText.slice(Math.max(0, m.index - 35), m.index + p.length + 35).trim();
        failures.push(`[BLOG-PHRASE] ${rel}: "${p}" — …${ctx}…`);
      }
    }
  }

  // AC3 — banned terms. A post body is exempt (the floor above stands in); the index and topic pages
  // keep it after their exact post titles and descriptions are subtracted; everything else keeps it.
  if (kind !== "post") {
    for (const phrase of ALLOWED) scrubbed = scrubbed.replaceAll(isBlog ? normalizeBlog(phrase) : normalize(phrase).toLowerCase(), " ");
    // A captured sentence on a stock page, cleared whole in src/analysis/stocks.mjs (check-content.mjs).
    for (const sentence of cleared) scrubbed = scrubbed.replaceAll(normalize(sentence).toLowerCase(), " ");
    if (kind === "list") for (const s of listStrings) {
        const n = normalizeBlog(s);
        if (n.length >= MIN_SUBTRACT) scrubbed = scrubbed.replaceAll(n, " ");
      }
    for (const re of BANNED) {
      for (const m of scrubbed.matchAll(re)) {
        const ctx = scrubbed.slice(Math.max(0, m.index - 35), m.index + m[0].length + 35).trim();
        failures.push(`[AC3] ${rel}: banned term "${m[0]}" — …${ctx}…`);
      }
    }
  }

  if (isBlog) {
    const slug = kind === "post" ? /^blog\/([^/]+)\//.exec(rel)[1] : null;
    failures.push(...markupFailures(doc, rel, kind, slug, allowedScripts));
    failures.push(...searchBoxFailures(doc, rel, kind === "post" || /^blog\/(?:play|tools)\/[^/]+\/index\.html$/.test(rel)));
    const forms = doc.querySelectorAll("form");
    // A tool page (/blog/tools/<slug>) carries the post's door too (lab line 25), pinned the same way, with its own
    // slug as the campaign and the literals blog / tool.
    const tool = TOOL_PAGE.exec(rel)?.[1] ?? null;
    if (kind !== "post" && !tool && forms.length) failures.push(`[BLOG-DOOR] ${rel}: a form on a page that is not a post or a tool`);
    if (tool) {
      if (forms.length !== 1) failures.push(`[BLOG-DOOR] ${rel}: a tool page carries exactly one form, the door (found ${forms.length})`);
      else {
        for (const p of doorProblems(forms[0], tool)) failures.push(`[BLOG-DOOR] ${rel}: ${p}`);
        const v = (n) => forms[0].querySelector(`input[name="${n}"]`)?.getAttribute("value");
        if (v("utm_source") !== TOOL_DOOR.source || v("utm_medium") !== TOOL_DOOR.medium) failures.push(`[BLOG-DOOR] ${rel}: a tool door's utm_source/utm_medium are not "${TOOL_DOOR.source}"/"${TOOL_DOOR.medium}"`);
      }
      if (doc.querySelector("[form]")) failures.push(`[BLOG-DOOR] ${rel}: a control attached to a form from outside it`);
      if (forms.length === 1) failures.push(...toolDoorIsolation(doc, forms[0]).map((p) => `[BLOG-DOOR] ${rel}: ${p}`));
    }
    if (kind === "post") {
      if (forms.length > 1) failures.push(`[BLOG-DOOR] ${rel}: more than one form`);
      else if (forms.length === 1) for (const p of doorProblems(forms[0], slug)) failures.push(`[BLOG-DOOR] ${rel}: ${p}`);
      if (doc.querySelector("[form]")) failures.push(`[BLOG-DOOR] ${rel}: a control attached to a form from outside it`);
    }
  }
  return failures;
}

// ---------------------------------------------------------------------------------------------
// Content folder and addresses
// ---------------------------------------------------------------------------------------------

/**
 * Every file in the content folder must be `<slug>.md` with a valid, unreserved slug.
 * @param {string[]} fileNames names in `src/content/blog/`
 */
export function contentSlugFailures(fileNames) {
  const out = [];
  for (const name of fileNames) {
    const m = /^(.*)\.md$/.exec(name);
    if (!m || !isValidSlug(m[1])) out.push(`[BLOG-SLUG] src/content/blog/${name}: not a valid, unreserved <slug>.md`);
  }
  return out;
}

/** The `<loc>` addresses of a sitemap. */
export function sitemapLocs(xml) {
  return [...xml.matchAll(/<loc>\s*([^<]+?)\s*<\/loc>/g)].map((m) => m[1].replace(/&amp;/g, "&"));
}

/**
 * TYPED — /potato is reached from the videos and from the Instagram profile's /free (stock-analyst-platform#4776), and
 * its visits are counted as theirs, so no other reader may be led to it: noindex, in no sitemap, and linked from no
 * built page, under either address.
 * @param {{rel: string, html: string}[]} pages
 * @param {string[]} sitemaps  the built sitemap files' text
 */
export function typedPageFailures(pages, sitemaps) {
  const page = pages.find((p) => p.rel === "potato/index.html");
  if (!page) return ["[TYPED] potato/index.html is not built"];
  const failures = [];
  if (!/<meta name="robots" content="noindex"/.test(page.html)) failures.push("[TYPED] potato/index.html is not noindex");
  for (const { rel, html } of pages) if (/\shref="(?:https:\/\/twiceover\.io)?\/(?:potato|free)["/?#]/i.test(html.replace(/<link rel="canonical"[^>]*>/, ""))) failures.push(`[TYPED] ${rel}: links to /potato or /free, which are for the videos' viewers and the Instagram profile alone`);
  if (sitemaps.some((xml) => /\/potato\b/.test(xml))) failures.push("[TYPED] a sitemap lists /potato");
  return failures;
}

/** Blog addresses that were live and are no longer: a published address never changes (Decision 1). */
export function removedAddresses(previous, current) {
  const now = new Set(current);
  return previous.filter((u) => /^https?:\/\/[^/]+\/blog(?:\/|$)/.test(u) && !now.has(u));
}

// ---------------------------------------------------------------------------------------------
// DATA CREDIT — each built Terms page, the full one and the in-app copy, carries the market-data credit
// exactly once, linked (stock-analyst-platform#4675).
// ---------------------------------------------------------------------------------------------

export function dataCreditFailures(pages) {
  const failures = [];
  for (const rel of ["terms/index.html", "in-app/terms/index.html"]) {
    const page = pages.find((p) => p.rel === rel);
    const count = page ? textOf(page.html).split(DATA_CREDIT).length - 1 : 0;
    if (count !== 1) {
      failures.push(`[DATA-CREDIT] ${rel}: carries "${DATA_CREDIT}" ${count} times, not once`);
    } else {
      const links = [...parse(page.html).querySelectorAll(`a[href="${DATA_CREDIT_URL}"]`)];
      if (!links.some((a) => normalize(a.textContent) === DATA_CREDIT)) {
        failures.push(`[DATA-CREDIT] ${rel}: "${DATA_CREDIT}" is not linked to ${DATA_CREDIT_URL}`);
      }
    }
  }
  return failures;
}

// ---------------------------------------------------------------------------------------------
// BADGE CREDIT — a page that shows a store badge needs Apple's and Google's trademark credit on the
// built Terms page (Security's store-badge ruling, stock-analyst-platform#4597). "Shows a store badge"
// is BADGE_MARKER, which StoreBadges.astro puts on every badge and nothing else carries. Fail closed:
// a page that references the badge art without the marker is a badge the check cannot read, and fails.
// ---------------------------------------------------------------------------------------------

const BADGE_ART_REF = /\/badges\/[a-z-]+\.svg/;

export function badgeCreditFailures(pages, credit = STORE_BADGE_CREDIT) {
  const failures = [];
  const badgePages = [];
  for (const { rel, html } of pages) {
    const marked = html.includes(`${BADGE_MARKER}=`);
    if (!marked && BADGE_ART_REF.test(html)) {
      failures.push(`[BADGE-CREDIT] ${rel}: store badge art without ${BADGE_MARKER} — the credit check cannot read it`);
    }
    if (marked) badgePages.push(rel);
  }
  if (badgePages.length === 0) return failures;
  const terms = pages.find((p) => p.rel === "terms/index.html");
  if (!terms) {
    failures.push(`[BADGE-CREDIT] ${badgePages.join(", ")} show a store badge, and no built Terms page carries the credit`);
  } else if (!textOf(terms.html).includes(normalize(credit))) {
    failures.push(`[BADGE-CREDIT] ${badgePages.join(", ")} show a store badge, and terms/index.html lacks the trademark credit`);
  }
  return failures;
}

// ---------------------------------------------------------------------------------------------
// CHARGE — no bare plan charge on any built page (ADR 0453; stock-analyst-platform#3122). Prices are
// tax-exclusive, so a sentence stating what a plan charges says "plus (any) applicable (sales) tax".
// Read off the BUILT pages, so it holds whatever file, folder or component the words came from.
//
//   Which sentences (ADR 0453 Amendment 1): one that says what a trader will be charged — charged,
//   billed, renews, "you pay $X" or "then $X". A sentence that only states a price ("Core is $39 a month") is a
//   price tag in prose and owes nothing (item 3).
//   Which figures: outside /blog, a plan price, or any non-zero dollar figure by the month (so a stale
//   price is caught too). Under /blog, where $39 is usually somebody's share price, only a plan price
//   by the month, or a plan price in a sentence that names TwiceOver.
//   The prices are the pricing page's own Offer data, so a price change needs no edit here.
// ---------------------------------------------------------------------------------------------

// "plus": the tax comes on top ("including applicable tax" would call the figure final). "sales" is optional:
// ADR 0453 Amendment 1 moves to "plus any applicable tax" on the first non-US checkout.
const TAX_QUALIFIER = /\bplus\s+(?:any\s+)?applicable\s+(?:sales\s+)?tax(?:es)?\b/i;
// A dollar figure ("$39", "USD 39", "39 dollars"); "$39.8M" and "$39 billion" are not prices of ours.
const DOLLARS = /(?:\$|\bUSD)\s?(\d+(?:,\d{3})*(?:\.\d+)?)(?![\d,]*\d)(?!\.\d)(?!\s?(?:[KMBT]\b|thousand|million|billion|trillion))|\b(\d+(?:\.\d\d)?)\s+dollars\b/gi;
// What may follow it to make it a monthly figure: "/mo", "/ month", " a month", " per month", "-a-month", " monthly".
const BY_THE_MONTH = /^(?:\s*USD)?(?:\s*\/\s*mo(?:nth)?|(?:\s+|-)(?:a|per|each|every)(?:\s+|-)month|\s+monthly)\b/i;
// The words that make a sentence a charge, not a price tag.
const CHARGE_WORDS = /\b(?:charg(?:e|es|ed|ing)|bill(?:s|ed|ing)?|renew(?:s|ed|al|als|ing)?)\b|\b(?:then[,:]?|you(?:'ll|\s+will)?\s+pay)\s+(?:(?:just|only)\s+)?(?:\$|USD\b)/i;
const BLOCK_EDGE = "\u0001";

const jsonLdOf = (doc) => [...doc.querySelectorAll('script[type="application/ld+json"]')].map((s) => JSON.parse(s.textContent));
const stringsIn = (value) => (typeof value === "string" ? [value] : value && typeof value === "object" ? Object.values(value).flatMap(stringsIn) : []);

/** The prices above zero in the pricing page's Offer structured data. */
export function planPrices(pricingHtml) {
  return jsonLdOf(parse(pricingHtml)).flatMap((d) => d.offers ?? []).map((o) => Number(o.price)).filter((n) => n > 0);
}

/** Every sentence a reader, a screen reader or a search result can meet on a page; none crosses a block. */
function sentencesOf(html) {
  const doc = parse(html);
  const parts = jsonLdOf(doc).flatMap(stringsIn);
  for (const el of doc.querySelectorAll("script, style")) el.remove();
  for (const el of doc.querySelectorAll("*")) {
    for (const a of TEXT_ATTRS) if (el.hasAttribute(a)) parts.push(el.getAttribute(a));
    const tag = el.tagName.toLowerCase();
    if (BLOCK.has(tag) || tag === "text") {
      el.before(BLOCK_EDGE);
      el.after(BLOCK_EDGE);
    }
  }
  for (const m of doc.querySelectorAll("meta[content]")) parts.push(m.getAttribute("content"));
  parts.push(doc.documentElement.textContent);
  return parts
    .flatMap((p) => p.replace(INVISIBLE, "").split(BLOCK_EDGE))
    .flatMap((block) => normalize(block).split(/(?<=[.!?]["')\]]?)\s+/))
    .filter(Boolean);
}

/** True when the sentence says what a trader will be charged, so it owes the tax qualifier. */
function statesCharge(sentence, prices, inBlog) {
  if (!CHARGE_WORDS.test(sentence)) return false;
  return [...sentence.matchAll(DOLLARS)].some((m) => {
    const amount = Number((m[1] ?? m[2]).replace(/,/g, ""));
    const byTheMonth = BY_THE_MONTH.test(sentence.slice(m.index + m[0].length));
    const ours = prices.includes(amount);
    return inBlog ? ours && (byTheMonth || /twiceover/i.test(sentence)) : ours || (amount > 0 && byTheMonth);
  });
}

/** @param {{rel:string, html:string}[]} pages every built page */
export function chargeFailures(pages) {
  const pricing = pages.find((p) => p.rel === "pricing/index.html");
  const prices = pricing ? planPrices(pricing.html) : [];
  if (prices.length === 0) return ["[CHARGE] control: no plan price in the Offer data of pricing/index.html — the check is blind"];
  const failures = [];
  const pricingSentences = sentencesOf(pricing.html);
  for (const price of prices) {
    if (!pricingSentences.some((s) => statesCharge(s, [price], false))) {
      failures.push(`[CHARGE] control: pricing/index.html has no sentence charging $${price} — the check is blind`);
    }
  }
  for (const { rel, html } of pages) {
    for (const s of new Set(sentencesOf(html))) {
      if (statesCharge(s, prices, rel.startsWith("blog/")) && !TAX_QUALIFIER.test(s)) {
        failures.push(`[CHARGE] ${rel}: a charge without "plus any applicable sales tax" — "${s.slice(0, 160)}"`);
      }
    }
  }
  return failures;
}
