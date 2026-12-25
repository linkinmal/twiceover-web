import { defineConfig } from "astro/config";
import sitemap from "@astrojs/sitemap";
import { remarkNoHtml } from "./src/blog/remark-no-html.mjs";
import { remarkEmailLink } from "./src/blog/remark-email-link.mjs";
import { blogContentDir } from "./src/blog/content-dir.mjs";
import { readPostTimes, sitemapSerialize } from "./src/blog/sitemap.mjs";
import { stylesInPage } from "./src/styles-in-page.mjs";

// Static output; pages build as <path>/index.html so Cloudflare Workers Static
// Assets serves each route at its clean per-path URL (#39 AC1/AC6).
export default defineConfig({
  site: "https://twiceover.io",
  trailingSlash: "never",
  // A blog post is Markdown only: raw HTML in one fails the build (ADR 1090 Decision 11).
  markdown: { remarkPlugins: [remarkNoHtml, remarkEmailLink] },
  // /in-app/* are the iOS app's chromeless legal copies (stock-analyst-platform#4033) —
  // noindex, and the full /terms, /privacy and /cookies stay the pages search finds.
  // /potato is reached from the videos and the Instagram profile: noindex, so that its visits are theirs alone (stock-analyst-platform#4776).
  // A post's <lastmod> is its true last-changed date (updatedAt, else publishAt) — ADR 1090 Decision 7.
  integrations: [
    sitemap({
      filter: (page) => !/^\/(?:in-app\/|potato\/?$)/.test(new URL(page).pathname),
      serialize: sitemapSerialize(readPostTimes(blogContentDir(process.env))),
    }),
    // Last: it rewrites the built pages so each carries its own styles (stock-analyst-platform#4368).
    stylesInPage(),
  ],
});
