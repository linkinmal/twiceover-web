/**
 * Choose your path: assignment (a game): its entry file (ADR 1127 Decision 2), read by the loader in src/blog/playables.mjs. The folder's name is the slug and the loader checks they
 * agree; the address (/blog/play/<slug>) and the bundle (/js/blog-<slug>.js) follow from the slug and the kind.
 * `updatedAt` moves only on a real change to the page's content (the post rule, applied here by hand). `art` is the
 * hub's picture cell: a static string, no script and no data from a reader or a post.
 */
export default {
  slug: "choose-your-path-assignment",
  kind: "game",
  title: "Choose your path: assignment",
  label: "Choose your path: assignment",
  deck: "You sold a put, and on expiry day it is in the money. Pick a path at each step and see what follows, with the figures for every ending.",
  description: "A game: a put you sold ends in the money. Pick a path at each step, see what assignment brings, and find all four endings.",
  look: "ticket",
  topic: "expiration-assignment",
  terms: "cash-secured put, short put, put assignment, csp, wheel, exercise, in the money put, itm, selling puts, sold a put",
  updatedAt: "2026-12-04T03:00:00-05:00",
  art:
    '<svg class="pa" viewBox="0 0 200 100" role="img" aria-label="A path that splits in two, then in three">' +
    '<path d="M14 50H64M64 50L104 24M64 50L104 76M104 24H138M104 76L144 52M104 76H144M104 76L144 96" stroke="#17131F" stroke-width="3" fill="none"/>' +
    '<circle cx="14" cy="50" r="7" fill="#4B1FD1"/><circle cx="64" cy="50" r="6" fill="#17131F"/><circle cx="104" cy="76" r="6" fill="#17131F"/>' +
    '<rect x="138" y="17" width="14" height="14" fill="#4B1FD1"/><rect x="144" y="45" width="14" height="14" fill="#4B1FD1"/>' +
    '<rect x="144" y="69" width="14" height="14" fill="#4B1FD1"/><rect x="144" y="89" width="14" height="11" fill="#4B1FD1"/></svg>',
};
