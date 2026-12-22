/**
 * The Blog links on twiceover.io (stock-analyst-platform blog.md §1 ruling 10a/10b, #3829):
 * header "Blog" before Pricing and hidden below 640px; footer "Blog" before Terms; footer nav
 * labelled "Footer". Source-level, like header-action-controls.test.mjs. Ruling 10d (#4357): no
 * blog link carries a `?ref=` tag or any other query string.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const root = new URL("../../", import.meta.url).pathname;
const base = readFileSync(root + "src/layouts/Base.astro", "utf8");
const home = readFileSync(root + "src/pages/index.astro", "utf8");
const css = readFileSync(root + "src/styles/site.css", "utf8");

const nav = (label) => new RegExp(`<nav class="[^"]*" aria-label="${label}">([\\s\\S]*?)</nav>`).exec(base)?.[1] ?? "";
const hrefs = (html) => [...html.matchAll(/<a\b[^>]*\bhref="([^"]+)"/g)].map((m) => m[1]);

describe("Blog links", () => {
  it("links every Blog address plain, with no ?ref= tag or other query (ruling 10d)", () => {
    const blog = [...base.matchAll(/href=\{?["`](\/blog[^"`]*)["`]/g), ...home.matchAll(/href=\{?["`](\/blog[^"`]*)["`]/g)].map((m) => m[1]);
    expect.soft(blog.length, "blog hrefs found in Base.astro and index.astro").toBeGreaterThanOrEqual(4);
    expect.soft(blog.filter((h) => h.includes("?"))).toEqual([]);
  });

  it("puts header Blog before Pricing", () => {
    expect(hrefs(nav("Primary"))).toEqual(["/blog", "/pricing"]);
  });

  it("puts footer Blog after the content links and right before Terms, under the label Footer", () => {
    // blog.md §1 ruling 10b: content links first (the explainers, then Blog), then the policies. "Our trades"
    // (/book) joins ahead of them from the book's switch day (stock-analyst-platform#4707).
    const links = hrefs(nav("Footer"));
    // The stock pages link (stock-analyst-platform#4594) is a content link, printed only by a build that has a page.
    expect(links.slice(0, 6)).toEqual(["/book", "/how-our-analysis-works", "/your-portfolio", "/analysis", "/blog", "/terms"]);
    expect(base).toContain('{ourTrades && <a href="/book">Our trades</a>}');
    expect(base).not.toContain("Policies and contact");
  });

  it("hides only the header Blog link below 640px, in the block that hides Sign in", () => {
    const block = /@media \(max-width: 639px\) \{([\s\S]*?)\n\}/.exec(css)?.[1] ?? "";
    expect(block).toMatch(/\.site-header__signin \{ display: none; \}/);
    expect(block).toMatch(/\.site-nav a\.site-nav__blog \{ display: none; \}/);
    // Specificity matters: `.site-nav a` sets display, so a bare `.site-nav__blog` rule would lose to it.
    expect(block).not.toMatch(/(^|[\s,])\.site-nav__blog\s*[,{]/);
  });
});
