/**
 * Has it moved past your breakevens after earnings? (a tool; stock-analyst-platform#4764): its entry file (ADR 1127 Decision 2),
 * read by the loader in src/blog/playables.mjs. The folder's name is the slug; the Worker counts a browser by this page's
 * bundle address (worker/index.js, COUNTED_SCRIPTS), so the slug does not change. `updatedAt` moves only on a real change
 * to the page's content, not when a report's move comes in. `art` is the hub's picture cell: a static string. `image` is
 * what a shared link shows; it names the year and stays true when the page's moves change. Its drawing is the Designer's
 * (stock-analyst-platform, ai-team/design/assets/tool-link-images-4764-2026-12-26).
 */
export default {
  slug: "past-breakevens",
  kind: "tool",
  title: "Has it moved past your breakevens after earnings?",
  label: "Has it moved past your breakevens after earnings?",
  deck: "Pick a stock and type your options trade. See after how many of its last four earnings reports the stock moved further than your breakevens are from today's price.",
  description: "Type an options trade and see your breakevens over how far the stock moved after each of its last four earnings reports. Calls, puts, spreads, straddles, iron condors.",
  look: "exhibit",
  topic: "earnings",
  terms: "earnings move, breakeven calculator, iron condor earnings, straddle earnings, credit spread earnings, past earnings moves, post earnings move, holding through earnings, expected move, options breakeven",
  updatedAt: "2026-12-25T07:00:00-05:00",
  image: {
    src: "/og-past-breakevens-2026.png",
    alt: "Bank of America after its four earnings reports in 2026, against breakevens 3% away. 14 January, down 3.8%, past the lower one. 15 April, up 1.8%, and 14 July, up 1.9%, inside. 14 October, down 4.8%, past the lower one.",
  },
  art:
    '<svg class="pa" viewBox="0 0 200 100" role="img" aria-label="Four past moves over the ground between two breakevens: two stay inside it, two go past">' +
    '<rect x="0" y="22" width="200" height="50" fill="#E4E4E4"/><line x1="0" y1="46" x2="200" y2="46" stroke="#5B5F66" stroke-width="1"/>' +
    '<rect x="14" y="46" width="28" height="36" fill="#1F3BFF"/><rect x="67" y="32" width="20" height="14" fill="#FFFFFF" stroke="#5B5F66" stroke-width="1.5"/>' +
    '<rect x="115" y="30" width="20" height="16" fill="#FFFFFF" stroke="#5B5F66" stroke-width="1.5"/><rect x="158" y="46" width="28" height="48" fill="#1F3BFF"/>' +
    '<line x1="0" y1="22" x2="200" y2="22" stroke="#0B0B0C" stroke-width="2.5"/><line x1="0" y1="72" x2="200" y2="72" stroke="#0B0B0C" stroke-width="2.5"/></svg>',
};
