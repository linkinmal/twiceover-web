/**
 * The public stock pages, as they are served (stock-analyst-platform#4594, ADR 1201). The pages are static;
 * three things are decided on each request, because a build cannot know them:
 *
 *   1. what has expired. A projection past its date, the company's report or 14 days comes off here, so a page
 *      never waits for a deploy to stop showing an old call as current;
 *   2. how old the page is, where it says so;
 *   3. the tag on "Run it now" (Analytics, #4594): whether the reader came from a search engine, and the
 *      page's own utm_source, so our walks are not counted as readers.
 *
 * The page marks what to change with attributes; this module reads no header but the referrer and stores nothing.
 *
 *   data-until="<instant>"      the element is removed from that instant on
 *   data-from="<instant>"       the element is removed until that instant
 *   data-age-since="<instant>"  the element's text becomes the whole days since, in New York
 *   data-run="<TICKER>"         the link's address is written here (runHref)
 */
import { nyDate } from "../src/analysis/time.mjs";

export const isAnalysisPath = (pathname) => pathname === "/analysis" || pathname.startsWith("/analysis/");

/** An attribute's value in a tag's attribute text, or null. Double-quoted, as Astro writes them. */
const attr = (attrs, name) => new RegExp(`(?:^|\\s)${name}="([^"]*)"`).exec(attrs)?.[1] ?? null;

const VOID = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"]);
/** A comment, or a tag with its attributes (a ">" inside a quoted value does not end it). */
const TOKEN = /<!--[\s\S]*?-->|<(\/?)([a-zA-Z][\w:-]*)((?:[^<>"']|"[^"]*"|'[^']*')*)>/g;

const tokens = (html) =>
  [...html.matchAll(TOKEN)]
    .filter((m) => m[2] !== undefined)
    .map((m) => ({
      start: m.index,
      end: m.index + m[0].length,
      close: m[1] === "/",
      name: m[2].toLowerCase(),
      attrs: m[3],
      empty: m[3].trimEnd().endsWith("/") || VOID.has(m[2].toLowerCase()),
    }));

/** The index of the tag that closes the element opened at `i`. Throws rather than guess where it ends. */
function closingOf(list, i) {
  let depth = 1;
  for (let j = i + 1; j < list.length; j++) {
    const t = list[j];
    if (t.name !== list[i].name || t.empty) continue;
    depth += t.close ? -1 : 1;
    if (depth === 0) return j;
  }
  throw new Error(`no closing tag for <${list[i].name}>`);
}

/** Off from `until`; off before `from`. A value that is not an instant takes the safe side: expired. */
function hidden(attrs, now) {
  const until = attr(attrs, "data-until");
  if (until !== null && !(now < Date.parse(until))) return true;
  const from = attr(attrs, "data-from");
  return from !== null && now < Date.parse(from);
}

const daysSince = (since, now) => Math.max(0, Math.round((Date.parse(nyDate(now)) - Date.parse(nyDate(since))) / 86_400_000));

/** The page as of `now`: what has expired is gone from the HTML, not hidden in it. */
export function applyClock(html, now) {
  const list = tokens(html);
  let out = "";
  let at = 0;
  for (let i = 0; i < list.length; i++) {
    const t = list[i];
    if (t.close || t.start < at) continue;
    if (hidden(t.attrs, now)) {
      out += html.slice(at, t.start);
      at = t.empty ? t.end : list[closingOf(list, i)].end;
      continue;
    }
    const since = attr(t.attrs, "data-age-since");
    if (since !== null && !t.empty && !Number.isNaN(Date.parse(since))) {
      out += html.slice(at, t.end) + daysSince(since, now);
      at = list[closingOf(list, i)].start;
    }
  }
  return out + html.slice(at);
}

/** Analytics' list (#4594): the origins that mean a search engine sent the reader, and Google's Android app. */
const SEARCH_ORIGIN =
  /^https:\/\/((www\.)?google\.[a-z]{2,3}(\.[a-z]{2})?|(www\.|cn\.)?bing\.com|duckduckgo\.com|([a-z]{2}\.)?search\.yahoo\.com|search\.brave\.com|(www\.)?ecosia\.org)$/;
const SEARCH_APP = "android-app://com.google.android.googlequicksearchbox";

export function fromSearch(referer) {
  if (!referer) return false;
  if (referer.startsWith(SEARCH_APP)) return true;
  try {
    return SEARCH_ORIGIN.test(new URL(referer).origin);
  } catch {
    return false;
  }
}

export const SOURCE_PATTERN = /^[A-Za-z0-9._-]{1,64}$/;

/** "Run it now". The committed page holds the defaults; the Worker writes the reader's two tags over them. */
export function runHref(ticker, { source = "site", medium = "analysis" } = {}) {
  return `/go/try?${new URLSearchParams({ ticker, utm_source: source, utm_medium: medium, utm_campaign: ticker, at: "analysis" })}`;
}

export function tagRunLinks(html, tags) {
  return html.replace(TOKEN, (tag, close, name, attrs) => {
    if (close !== "" || name?.toLowerCase() !== "a") return tag;
    const ticker = attr(attrs, "data-run");
    if (ticker === null || !/^[A-Z]{1,6}$/.test(ticker)) return tag;
    return tag.replace(/(\shref=")[^"]*(")/, `$1${runHref(ticker, tags).replaceAll("&", "&#38;")}$2`);
  });
}

/**
 * The served page. Never cached, and nothing a browser can revalidate against: a 304 would show its own copy,
 * with yesterday's price in it. A page whose markers cannot be read is not served at all.
 */
export async function livePage(response, { searchParams, referer, now }) {
  const headers = new Headers(response.headers);
  for (const h of ["etag", "last-modified", "content-length"]) headers.delete(h);
  headers.set("cache-control", "no-store");
  const source = searchParams.get("utm_source") ?? "";
  const tags = {
    source: SOURCE_PATTERN.test(source) ? source : "site",
    medium: fromSearch(referer) ? "analysis-search" : "analysis",
  };
  let html;
  try {
    html = tagRunLinks(applyClock(await response.text(), now.getTime()), tags);
  } catch {
    headers.set("content-type", "text/plain; charset=utf-8");
    return new Response("This page is unavailable right now.", { status: 503, headers });
  }
  return new Response(html, { status: response.status, headers });
}
