/**
 * The option payoff calculator (a tool): its entry file (ADR 1127 Decision 2), read by the loader in src/blog/playables.mjs. The folder's name is the slug and the loader checks they
 * agree; the address (/blog/tools/<slug>) and the bundle (/js/blog-<slug>.js) follow from the slug and the kind.
 * `updatedAt` moves only on a real change to the page's content (the post rule, applied here by hand). `art` is the
 * hub's picture cell: a static string, no script and no data from a reader or a post.
 */
export default {
  slug: "option-payoff-calculator",
  kind: "tool",
  title: "Option payoff calculator",
  label: "Option payoff calculator",
  deck: "Pick an option structure. See what it is worth on its last day at every stock price, and where it breaks even. Then change its strikes and premiums.",
  description: "Option payoff calculator: pick one of six option structures, type strikes and premiums, and see profit or loss at expiration at every price.",
  look: "blueprint",
  topic: "option-math",
  terms: "payoff diagram, profit and loss, breakeven, long call, long put, covered call, cash-secured put, vertical spread, straddle, max loss",
  updatedAt: "2026-12-16T10:00:00-05:00",
  art:
    '<svg class="pa" viewBox="0 0 200 100" role="img" aria-label="A payoff line: flat, then rising">' +
    '<line x1="0" y1="60" x2="200" y2="60" stroke="#7FA3D1" stroke-width="1" stroke-dasharray="3 4"/>' +
    '<polyline points="0,82 104,82 196,10" fill="none" stroke="#FFB347" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"/>' +
    '<circle cx="132" cy="60" r="5" fill="#0F3563" stroke="#F4F7FB" stroke-width="2"/></svg>',
};
