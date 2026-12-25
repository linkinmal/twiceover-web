/**
 * The words no page of ours may carry (#39 AC3), and the form a text is read in. Their own file, with no package
 * behind it: the judge of the site's data (ci/site-data-rules.mjs) runs where nothing is installed.
 * content-rules.mjs scans the built pages with the same list.
 */
export const BANNED = [
  /\bbuy\b/g,
  /\bsell\b/g,
  /\bbuy now\b/g,
  /\bsell now\b/g,
  /\bstrong buy\b/g,
  /\brecommend(?:s|ed|ation|ations)?\b/g,
  /\bsuitable\b/g,
  /\bsuitability\b/g,
  /\badvice\b/g,
  /\badvise(?:s|d)?\b/g,
  /\byou should\b/g,
];

export const normalize = (s) => s.replace(/\s+/g, " ").replace(/[‘’]/g, "'").replace(/[“”]/g, '"').trim();
