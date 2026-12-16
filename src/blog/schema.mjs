/**
 * schema — the closed front-matter schema of a blog post (ADR 1090 Decisions 1 and 11).
 *
 * Closed: an unknown key fails, at the top and inside `image`. Every enumerated field is drawn from
 * `vocabulary.mjs`; every image path must sit in the one image directory and be a raster type, so the
 * post-only review lane (PR 5) can allow exact paths and nothing else. The post's address is its
 * file name (checked by `isValidSlug`), never a front-matter field.
 */
// `zod` itself, pinned to the version the lockfile resolves for astro, not `astro/zod`: the verify job's share-card gate validates posts
// with this schema and must not load astro (ADR 1127 Decision 3; ci/pipeline.test.mjs).
import { z } from "zod";
import symbolIndex from "../data/symbol-index.json" with { type: "json" };
import { parsePublishTime } from "./publish.mjs";
import { readStocks, readTerms } from "./search/keys.mjs";
import { readSources } from "./sources.mjs";
import { BUILDS, LENSES, LOOK_NAMES, TOPICS } from "./vocabulary.mjs";

const noMarkup = (s) => !/[<>]/.test(s);
// YAML turns an unquoted timestamp into a Date, and one with no offset into a UTC instant — a silent
// hour-shift for a post meant for 07:00 New York. So the value must be a quoted string, and a Date fails.
const QUOTED = { invalid_type_error: 'write the time in quotes, such as "2026-10-12T07:00:00-04:00"' };
const time = z.string(QUOTED).refine((s) => parsePublishTime(s) !== null, "an ISO time with an offset, such as 2026-10-12T07:00:00-04:00");

const image = z
  .object({
    src: z.string().regex(/^\/blog-images\/[a-z0-9][a-z0-9._-]*\.(?:png|jpe?g|webp|avif)$/, "a flat PNG, JPEG, WebP or AVIF file in /blog-images/"),
    alt: z.string().min(1).max(300).refine(noMarkup, "no markup"),
    source: z.string().min(1).max(200).refine(noMarkup, "no markup"),
    licence: z.string().min(1).max(200).refine(noMarkup, "no markup"),
  })
  .strict();

// The one figure a post turns on, printed in its index tile (the kit's `.t-fig` and its note).
const figure = z
  .object({
    value: z.string().min(1).max(14).refine(noMarkup, "no markup"),
    note: z.string().min(1).max(80).refine(noMarkup, "no markup"),
  })
  .strict();

// A quoted line that a reader function turns into a list; its reason becomes the build's failure.
const listLine = (message, read) =>
  z.string({ invalid_type_error: message }).transform((s, ctx) => {
    const r = read(s);
    if (!r.ok) {
      ctx.addIssue({ code: "custom", message: r.reason });
      return z.NEVER;
    }
    return r.entries;
  });

// One line of short names, each with an optional https link; the page draws it as the Sources line.
const sources = listLine("sources must be a quoted line of names", readSources);

// What blog search matches beyond the title and description (ADR 1197). Optional until the search box ships.
const LISTED = new Set(symbolIndex.symbols.map(([symbol]) => symbol));
const stocks = listLine("stocks must be a quoted line of symbols", (s) => readStocks(s, LISTED));
const terms = listLine("terms must be a quoted line", readTerms);

export const postSchema = z
  .object({
    title: z.string().min(1).max(140).refine(noMarkup, "no markup"),
    description: z.string().min(20).max(300).refine(noMarkup, "no markup"),
    publishAt: time,
    updatedAt: time.optional(),
    topic: z.enum(TOPICS),
    lens: z.enum(LENSES),
    build: z.enum(BUILDS),
    look: z.enum(LOOK_NAMES),
    hit: z.string().min(1).max(60).refine(noMarkup, "no markup").optional(),
    figure: figure.optional(),
    image: image.optional(),
    sources,
    stocks: stocks.optional(),
    terms: terms.optional(),
  })
  .strict()
  .refine((p) => p.hit === undefined || p.title.includes(p.hit), { path: ["hit"], message: "must be words that appear in the title" });
