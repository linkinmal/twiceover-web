/**
 * Every place TwiceOver runs, in one list (stock-analyst-platform#4720): the next venue is one line here.
 * `footer` puts it in the site and blog footers' follow links, in this order. `profile` puts it in the
 * Organization record's sameAs: a page that is the brand's own profile, so not an invite link.
 * Links stay untagged: no query string, no utm_*, no ref (Security ruling,
 * https://github.com/linkinmal/stock-analyst-platform/issues/4235#issuecomment-6128787811; ci/blog-build.test.mjs holds it).
 */
export const VENUES = Object.freeze([
  // X suspended @TwiceOverApp on 7 Dec 2026, so the profile reads "Account suspended" to anyone who follows
  // a link to it (stock-analyst-platform#3046). Off both lists until the account returns; then set both back to true.
  Object.freeze({ name: "X", href: "https://x.com/TwiceOverApp", footer: false, profile: false }),
  Object.freeze({ name: "YouTube", href: "https://www.youtube.com/@twiceover-io", footer: true, profile: true }),
  // The server's general invite, which never expires. An invite is not a profile page, so not in sameAs.
  Object.freeze({ name: "Discord", href: "https://discord.gg/fAujRmfgav", footer: true, profile: false }),
  // The store page of the paid room.
  Object.freeze({ name: "Whop", href: "https://whop.com/twiceover", footer: true, profile: true }),
  // Where the book is logged trade by trade.
  Object.freeze({ name: "thetagang", href: "https://thetagang.com/twiceover", footer: true, profile: true }),
]);

/** The footers' follow links, in order. */
export const FOLLOW = Object.freeze(VENUES.filter((v) => v.footer));

/** The Organization record the home page carries (src/pages/index.astro), so a post's author and publisher are that record. */
export const ORGANIZATION = Object.freeze({
  "@type": "Organization",
  name: "TwiceOver",
  url: "https://twiceover.io",
  logo: "https://twiceover.io/icon-192.png",
  sameAs: Object.freeze(VENUES.filter((v) => v.profile).map((v) => v.href)),
});
