/**
 * The site's link previews (stock-analyst-platform#4746, ADR 1200; the /app card, #4598).
 *
 * What is worth testing here is not that resvg draws pixels — it is what can silently go wrong between
 * the page and the committed picture: a card that stops matching the page, a drawing class with no
 * style, type under the legibility floor, a meta tag naming a file that is not there, and an old
 * shared link losing its picture.
 *
 * Scenario-grain: one Given/When per test, every promised facet soft-asserted together
 * (conventions.md §Testing, ADR 0062).
 */

import { describe, it, expect, beforeAll } from "vitest";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

import {
  APP_CARD,
  CARD,
  HOME_CARD,
  HOME_CARDS,
  LEGIBILITY_FLOOR_PX,
  PHONE_CARD_WIDTH_PX,
  REQUIRED_FACES,
  appCardSvg,
  chartStylesheet,
  homeCardSvg,
  loadStyleSources,
  parseTokens,
} from "./gen-og-cards.mjs";
import { APP_COPY } from "../src/app-launch.mjs";
import { PLACES, outlookPictureSvg } from "../src/charts/outlook-picture.mjs";
import { ANALYSIS_TITLE, PICTURE, READ_DAY, SHARE_CARD_FILE, exampleOn } from "../src/charts/site-fixture.mjs";
import { DATA_CREDIT } from "../src/data-credit.mjs";
import READ from "../src/data/home-read.json" with { type: "json" };
import { FACES as BLOG_SHARE_FACES } from "./blog-share/card.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(root, p), "utf8");

let sources;
beforeAll(() => {
  sources = loadStyleSources();
});

/** A PNG's IHDR carries its real dimensions at a fixed offset — the only statement of size that
 *  is the FILE's rather than something we asserted about it. */
const pngSize = (path) => {
  const b = readFileSync(path);
  return { magic: b.subarray(1, 4).toString("ascii"), w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
};

describe("the site card is the home page's first screen", () => {
  it("carries the page's headline, the analysis drawing and the domain, and none of the retired lines", () => {
    const svg = homeCardSvg();
    const headline = /<h1[^>]*>([^<]*)<\/h1>/.exec(read("src/pages/index.astro"))?.[1];

    expect.soft(HOME_CARD.headline.lines.join(" "), "one headline, on the page and on the card").toBe(headline);
    expect.soft(svg).toContain(`width="${CARD.w}" height="${CARD.h}"`);
    expect.soft(svg).toContain(`>${ANALYSIS_TITLE}</text>`);
    expect.soft(svg).toContain("twiceover.io");
    expect.soft(svg, "the price data's credit").toContain(`>${DATA_CREDIT}</text>`);
    expect.soft(svg).not.toContain("second look");
    expect.soft(svg).not.toContain("Depth, never a verdict.");
  });

  it("is named by the read's day and by the first projection still on it, so a changed picture has a new address", () => {
    const mid = READ.outlook.horizons.find((h) => h.horizon === "mid").ends;
    expect.soft(exampleOn(READ_DAY).shareFile).toBe(`og-card-analysis-${READ_DAY}.png`);
    expect.soft(HOME_CARDS.map((c) => c.file), "today's build names one of them").toContain(SHARE_CARD_FILE);
    expect.soft(HOME_CARDS.map((c) => [c.file, c.svg])).toEqual([
      [`og-card-analysis-${READ_DAY}.png`, "analysis.svg"],
      [`og-card-analysis-${READ_DAY}-to-${mid}.png`, `analysis-to-${mid}.svg`],
      [`og-card-analysis-${READ_DAY}-price-only.png`, "analysis-price-only.svg"],
    ]);
  });

  it("keeps every label over consult 0752's floor at X's phone card width", () => {
    // The floor is an external commitment, so the numbers are literals here.
    expect.soft([LEGIBILITY_FLOOR_PX, PHONE_CARD_WIDTH_PX]).toEqual([6, 350]);
    const sizes = [...homeCardSvg().matchAll(/font-size:\s*([\d.]+)px/g)].map((m) => Number(m[1]));
    expect(sizes.length).toBeGreaterThan(8);
    expect((Math.min(...sizes) * PHONE_CARD_WIDTH_PX) / CARD.w).toBeGreaterThanOrEqual(LEGIBILITY_FLOOR_PX);
  });

  it("carries every rule the page gives what it draws", () => {
    const body = outlookPictureSvg("share", PICTURE);
    const used = [...new Set([...body.matchAll(/class="([^"]+)"/g)].flatMap((m) => m[1].split(/\s+/)).filter(Boolean))];
    // `op` and `op--share` only place the drawing in the page's column; the card places it itself.
    const styledOnThePage = used.filter((c) => !/^op(--|$)/.test(c) && new RegExp(`\\.${c}(?![\\w-])[^{}]*\\{`).test(sources.siteCss));
    const styledOnTheCard = new Set([...chartStylesheet(sources).matchAll(/\.(op-[\w-]+)/g)].map((m) => m[1]));

    expect(styledOnThePage.length, "the drawing uses classes the page styles").toBeGreaterThan(8);
    expect(styledOnThePage.filter((c) => !styledOnTheCard.has(c))).toEqual([]);
    expect.soft(chartStylesheet(sources), "no unresolved custom property reaches the SVG").not.toContain("var(--");
    expect.soft(body, "the share size is the drawing's own").toContain(`viewBox="0 0 ${PLACES.share.w} ${PLACES.share.h}"`);
  });

  it("refuses to emit a drawing whose rule or token is gone", () => {
    expect(() => chartStylesheet({ ...sources, siteCss: "/* emptied */" })).toThrow(/no rule for '\.op text'/);
    expect(() => chartStylesheet({ ...sources, siteCss: ".op text { fill: var(--nope); }" })).toThrow(/unknown token --nope/);
  });

  it("reads the light theme's tokens and never the dark block's", () => {
    const t = parseTokens(':root {\n  --a: #LIGHT;\n}\n[data-theme="dark"] {\n  --a: #DARK;\n  --b: #ONLYDARK;\n}\n');

    expect.soft(t.get("a"), "light wins").toBe("#LIGHT");
    expect.soft(t.has("b"), "a dark-only token is not visible at all").toBe(false);
  });
});

describe("the committed artwork cannot drift from what the page draws", () => {
  it.each([
    ...HOME_CARDS.map((card) => [card.file, card, () => homeCardSvg(undefined, card.example)]),
    [APP_CARD.file, APP_CARD, appCardSvg],
  ])("%s: the committed SVG is what the generator draws today, and the PNG is 1200×630", (_file, card, draw) => {
    // If this fails, the drawing, the fixture or a token moved: re-run `npm run gen:og-cards`, look at
    // the cards, and commit the new files.
    expect(draw()).toBe(read(join("scripts/og-cards", card.svg)));
    expect.soft(pngSize(join(root, "public", card.file))).toEqual({ magic: "PNG", w: CARD.w, h: CARD.h });
  });
});

describe("where the pages point", () => {
  it.each(["src/layouts/Base.astro", "src/layouts/BlogBase.astro"])("%s feeds both share tags from the one file name", (layout) => {
    const src = read(layout);
    expect.soft(src).toContain("new URL(`/${SHARE_CARD_FILE}`, Astro.site)");
    expect.soft(src).toMatch(/og:image"\s+content=\{ogImageURL\}/);
    expect.soft(src).toMatch(/twitter:image"\s+content=\{ogImageURL\}/);
    expect.soft(src).toContain('content="1200"');
    expect.soft(src).toContain('content="630"');
  });

  it("/app passes its own card", () => {
    expect(read("src/pages/app.astro")).toContain(`image="/${APP_CARD.file}"`);
  });

  it("keeps every address a link was already shared with", () => {
    // Meta: "Don't remove old images, as there maybe existing stories that reference the old image."
    for (const file of ["og-image.png", "og-card-path.png", "og-card-levels.png", "og-card-spread.png", "og-card-analysis-2026-12-18.png"]) {
      expect.soft(existsSync(join(root, "public", file)), file).toBe(true);
    }
  });

  it("carries exactly the static faces the rasterisers need: the four site-card faces and the blog share card's headline faces", () => {
    // The quietest failure here: resvg does not error on a missing face, it falls back.
    const onDisk = readdirSync(join(root, "scripts/og-fonts")).filter((f) => f.endsWith(".ttf"));
    // The per-post share card (ADR 1088 Amendment 2) adds one TTF per headline face its themes wear.
    const wanted = [...new Set([...REQUIRED_FACES, ...Object.values(BLOG_SHARE_FACES).map((f) => f.file)])];

    expect.soft([...onDisk].sort(), "the set is named, not globbed").toEqual(wanted.sort());
    for (const face of wanted) {
      expect.soft(statSync(join(root, "scripts/og-fonts", face)).size, `${face} is a real font, not a stub`).toBeGreaterThan(10000);
    }
  });
});

describe("the /app link preview", () => {
  it("carries Growth's headline and caption, and names no store, so one image serves every variant", () => {
    const svg = appCardSvg();
    expect.soft(APP_CARD.headline.lines.join(" ")).toBe(APP_COPY.headline);
    expect.soft(svg).toContain(APP_COPY.previewCaption);
    expect.soft(svg).not.toMatch(/App Store|Google Play|iPhone|Android/);
  });
});
