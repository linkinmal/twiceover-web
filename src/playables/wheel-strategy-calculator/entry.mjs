/**
 * Wheel strategy calculator (a tool): its entry file (ADR 1127 Decision 2), read by the loader in src/blog/playables.mjs. The folder's name is the slug and the loader checks they
 * agree; the address (/blog/tools/<slug>) and the bundle (/js/blog-<slug>.js) follow from the slug and the kind.
 * `updatedAt` moves only on a real change to the page's content (the post rule, applied here by hand). `art` is the
 * hub's picture cell: a static string, no script and no data from a reader or a post.
 */
export default {
  slug: "wheel-strategy-calculator",
  kind: "tool",
  title: "Wheel strategy calculator",
  label: "Wheel strategy calculator",
  deck: "Puts are sold until one is assigned, then calls until the shares are called away. Type your strikes, premiums and cycles: the page sets the premium collected beside what the stock did, and adds them up.",
  description: "Wheel strategy calculator: type the put and call strikes, premiums and cycles, and see the premium collected beside the stock result and the net, on one contract.",
  look: "house",
  topic: "expiration-assignment",
  terms: "options wheel, wheel options, wheeling, cash secured put, csp, covered call, assigned, called away, put premium, call premium",
  updatedAt: "2026-12-18T07:00:00-05:00",
  art:
    '<svg class="pa" viewBox="0 0 200 100" role="img" aria-label="A waterfall: two premium bars up, a stock bar down, the net">' +
    '<line x1="0" y1="80" x2="200" y2="80" stroke="#1A1814" stroke-width="1"/>' +
    '<rect x="8" y="56" width="34" height="24" fill="#14684B"/><rect x="58" y="32" width="34" height="24" fill="#14684B"/>' +
    '<rect x="108" y="32" width="34" height="40" fill="#A33028"/><rect x="158" y="72" width="34" height="8" fill="#1A1814"/></svg>',
};
