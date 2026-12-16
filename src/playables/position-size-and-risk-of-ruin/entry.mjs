/**
 * Position size and risk of ruin (a tool): its entry file (ADR 1127 Decision 2), read by the loader in src/blog/playables.mjs. The folder's name is the slug and the loader checks they
 * agree; the address (/blog/tools/<slug>) and the bundle (/js/blog-<slug>.js) follow from the slug and the kind.
 * `updatedAt` moves only on a real change to the page's content (the post rule, applied here by hand). `art` is the
 * hub's picture cell: a static string, no script and no data from a reader or a post.
 */
export default {
  slug: "position-size-and-risk-of-ruin",
  kind: "tool",
  title: "Risk of ruin calculator: how much to risk per trade",
  label: "Risk of ruin calculator: how much to risk per trade",
  deck: "Start with $10,000 and make 100 trades at fixed odds. You choose one thing: how much of the account each trade risks. The page counts how often that choice ends ahead, and how often the account falls to $5,000 first.",
  description: "Risk of ruin calculator: choose how much of a $10,000 account each of 100 trades risks, and see how often it falls to $5,000 first.",
  look: "newsprint",
  topic: "risk-sizing-behaviour",
  terms: "position sizing, risk per trade, drawdown, bet sizing, kelly criterion, risk management",
  updatedAt: "2026-12-16T10:00:00-05:00",
  art:
    '<svg class="pa" viewBox="0 0 200 100" role="img" aria-label="Paired bars, one row per size">' +
    '<rect x="0" y="8" width="170" height="16" fill="#14684B"/><rect x="0" y="34" width="130" height="16" fill="#14684B"/>' +
    '<rect x="130" y="34" width="50" height="16" fill="#A33028"/><rect x="0" y="60" width="60" height="16" fill="#14684B"/>' +
    '<rect x="60" y="60" width="130" height="16" fill="#A33028"/></svg>',
};
