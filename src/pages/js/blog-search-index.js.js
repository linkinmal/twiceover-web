// /js/blog-search-index.js: the blog search box's data module (ADR 1197 Decision 3), imported by the box on first
// focus and never loaded by a <script src>. Data only: `export default ` + JSON + `;`. The posts are the published
// ones and no other (getPublished), so a scheduled post is absent here as from every page. The symbols are the list
// the homepage box reads. The word lists, aliases and site pages are the matcher's (ADR 1197 Decision 3).
import symbolIndex from "../../data/symbol-index.json" with { type: "json" };
import { getPublished } from "../../blog/collection.mjs";
import { PLAYABLES } from "../../blog/playables.mjs";
import { buildRows, searchData } from "../../blog/search/index.mjs";

export async function GET() {
  const published = await getPublished();
  // With nothing published there is no game or tool page either (ADR 1090 Decision 2), so no row for one.
  const posts = buildRows({ posts: published, playables: published.length ? PLAYABLES : [], symbols: symbolIndex.symbols });
  return new Response(`export default ${JSON.stringify(searchData({ posts, symbols: symbolIndex.symbols }))};`, {
    headers: { "Content-Type": "text/javascript; charset=utf-8" },
  });
}
