/**
 * Implied move from a straddle (a tool): its entry file (ADR 1127 Decision 2), read by the loader in src/blog/playables.mjs. The folder's name is the slug and the loader checks they
 * agree; the address (/blog/tools/<slug>) and the bundle (/js/blog-<slug>.js) follow from the slug and the kind.
 * `updatedAt` moves only on a real change to the page's content (the post rule, applied here by hand). `art` is the
 * hub's picture cell: a static string, no script and no data from a reader or a post.
 */
export default {
  slug: "implied-move-from-a-straddle",
  kind: "tool",
  title: "Implied move calculator (from a straddle price)",
  label: "Implied move calculator (from a straddle price)",
  deck: "A straddle's price tells you how big a move the options market is pricing. Type the two numbers and see the range.",
  description: "Implied move calculator: type the stock price and the straddle price, and see the move options are pricing and the two breakevens.",
  look: "risograph",
  topic: "earnings",
  terms: "expected move, expected move calculator, atm straddle, earnings move, breakeven",
  updatedAt: "2026-12-16T10:00:00-05:00",
  art:
    '<svg class="pa" viewBox="0 0 200 100" role="img" aria-label="A V-shaped payoff line inside a shaded band">' +
    '<rect x="48" y="0" width="104" height="100" fill="#FFB511" opacity=".45"/>' +
    '<line x1="0" y1="50" x2="200" y2="50" stroke="#1A1814" stroke-width="1" stroke-dasharray="3 4"/>' +
    '<polyline points="0,8 100,92 200,8" fill="none" stroke="#0078BF" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"/></svg>',
};
