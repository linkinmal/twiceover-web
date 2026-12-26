#!/usr/bin/env node
/**
 * The site's two link previews. Run via `npm run gen:og-cards`; the PNGs are committed, like the
 * favicons.
 *
 *  - The site card (`HOME_CARD`, stock-analyst-platform#4746, ADR 1200): the home page's headline and the
 *    same Analysis card drawing its first screen shows. One per state the example goes through (`HOME_CARDS`).
 *  - The /app card (`APP_CARD`, stock-analyst-platform#4598), whose phone is drawn by `phoneSvg`.
 *
 * **A new example gets a new site card file; no site card is overwritten or deleted.** Every consumer caches on the URL
 * (Meta: *"Use a new URL for the new image or the image won't be updated"*), so links already shared keep
 * the picture they were shared with. That includes the three cards this set replaced
 * (`og-card-path.png`, `-levels.png`, `-spread.png`) and `og-image.png`, which nothing draws any more.
 *
 * **The drawing is emitted by the site's own chart module against `site-fixture.mjs`**, and its style is
 * read out of `site.css`, so the card cannot drift from the page. `gen-og-cards.test.mjs` holds the other
 * end: it rebuilds each card's SVG and compares it against the committed `scripts/og-cards/*.svg`.
 *
 * **Fonts.** resvg (2.6.2) cannot read woff2, and the repo's `public/fonts/*.woff2` are variable faces
 * whose default instance is ExtraLight — resvg has no axis instancing, so every weight would render at
 * wght 200 even after decompression. `scripts/og-fonts/` therefore holds STATIC faces instanced at exactly
 * the weights these cards use; see the README beside them for the command that produced them.
 */

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { APP_COPY } from "../src/app-launch.mjs";
import { DATA_CREDIT } from "../src/data-credit.mjs";
import { PLACES, outlookPictureSvg } from "../src/charts/outlook-picture.mjs";
import { ANALYSIS_TITLE, EXAMPLE, EXAMPLE_DAYS, PORTFOLIO, READ_DAY, RULE_MARK, exampleOn, pictureOf, signedMoney } from "../src/charts/site-fixture.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

/** The one size every consumer is told to expect — `og:image:width`/`height` in `Base.astro`. */
export const CARD = { w: 1200, h: 630 };

/** Consult 0752's floor, in px AS RENDERED — set after an X banner shipped a 5.2px disclaimer. */
export const LEGIBILITY_FLOOR_PX = 6;
/** X renders a large-image card at roughly this width on a phone, so a 1200px card is seen at 0.29x. */
export const PHONE_CARD_WIDTH_PX = 350;

/* ── Style: the site's own chart CSS, resolved ──────────────────────────────────────────────────── */

/** The classes the Analysis card's drawing uses, spelled as they appear in `site.css`.
 *  `gen-og-cards.test.mjs` holds the other end: a class the drawing uses and `site.css` styles must
 *  be on the card too. */
const DRAWING_SELECTORS = [
  ".op text", ".op .op-word, .op .op-big", ".op .op-label", ".op .op-pct, .op .op-ax--date", ".op .op-fig",
  ".op-now", ".op-hist", ".op-path", ".op-start", ".op-pt",
];

/** Reads `src/styles/tokens.css` and `src/styles/site.css`, building tokens.css first if the
 *  build has not run — it is generated and gitignored (ADR 0004), so a bare `vitest` can miss it. */
export function loadStyleSources() {
  const tokensPath = join(root, "src/styles/tokens.css");
  if (!existsSync(tokensPath)) {
    // Not swallowed: this only runs on a clean checkout with no build yet, which is precisely
    // where a failure would otherwise surface as a puzzling ENOENT on the next line.
    execFileSync(process.execPath, [join(root, "scripts/build-tokens.mjs")], { stdio: "pipe" });
  }
  return {
    tokens: parseTokens(readFileSync(tokensPath, "utf8")),
    siteCss: readFileSync(join(root, "src/styles/site.css"), "utf8"),
  };
}

/** The LIGHT theme's semantic properties. Social crawlers do not run the viewer's theme, so the card
 *  is light-only by decision (#2988) and the `[data-theme="dark"]` block is never read. */
export function parseTokens(css) {
  const light = css.slice(0, css.indexOf('[data-theme="dark"]') === -1 ? css.length : css.indexOf('[data-theme="dark"]'));
  const out = new Map();
  for (const [, name, value] of light.matchAll(/--([\w-]+):\s*([^;]+);/g)) out.set(name, value.trim());
  return out;
}

/** Pulls one selector's declaration block out of `site.css`. Throws rather than emitting a chart
 *  with a silently missing rule — a bare rule or an unstyled label is a forbidden state, not a
 *  cosmetic loss. */
function declarationsFor(siteCss, selector) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`(?:^|[};])\\s*${escaped}\\s*\\{([^}]*)\\}`, "m");
  const hit = re.exec(siteCss);
  if (!hit) throw new Error(`site.css has no rule for '${selector}' — the card cannot style its chart`);
  return hit[1]
    .split(";")
    .map((d) => d.trim())
    .filter(Boolean);
}

/** The stylesheet the card embeds: the site's own rules, with every `var(--x)` resolved. */
export function chartStylesheet({ siteCss, tokens }) {
  const rules = DRAWING_SELECTORS.map((selector) => {
    const declarations = declarationsFor(siteCss, selector).map((d) =>
      d
        .replace(/var\(--op-bg, (var\(--[\w-]+\))\)/g, "$1")
        .replace(/var\(--([\w-]+)\)/g, (_m, name) => {
          const v = tokens.get(name);
          if (v === undefined) throw new Error(`site.css '${selector}' reads unknown token --${name}`);
          return v;
        })
        .replace(/\s*:\s*/, ":"),
    );
    return `${selector}{${declarations.join(";")}}`;
  });
  // The module leaves some labels without their own family, inheriting the page's sans. An SVG
  // has no such ambient inheritance, so the default is stated.
  rules.unshift(`text{font-family:${tokens.get("font-family-sans")}}`);
  return rules.join("\n");
}

const ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" };
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ESCAPES[c]);

/** The "second look" mark, from `public/favicon.svg` — the canonical asset, not a second copy: its
 *  two bars are read out of the file so the card cannot drift from the favicon. */
function markSvg(tokens, at) {
  const favicon = readFileSync(join(root, "public/favicon.svg"), "utf8");
  const bars = [...favicon.matchAll(/<rect[^>]*\/>/g)].map((m) => m[0]);
  if (bars.length !== 2) throw new Error(`public/favicon.svg: expected the mark's 2 bars, found ${bars.length}`);
  const { x, y, size } = at;
  return (
    `<g transform="translate(${x} ${y}) scale(${size / 32})">` +
    bars.map((b) => b.replace(/fill="[^"]*"/, `fill="${tokens.get("color-accent-default")}"`)).join("") +
    `</g>`
  );
}

/* ── The /app link preview (app-launch-surfaces.md §3 S8, App-OG board, stock-analyst-platform#4598) ──
   /app passes it through Base.astro's `image` prop. The site's chassis with the neutral phone (Your
   Portfolio, flat), cropped by the card's bottom edge; Growth's headline and caption; no store named, so
   one image serves every variant. Positions are the board's own box edges at 1200×630, baselines set from
   the type sizes. */
export const APP_CARD = {
  file: "og-card-app.png",
  svg: "app.svg",
  /** Growth's headline at 60px serif in the board's 600px column: three lines. */
  headline: { x: 72, baselines: [212, 277, 342], lines: ["Your book,", "your rules,", "on your phone."] },
  caption: { x: 72, baseline: 404 },
  foot: { x: 72, baseline: 558, text: "twiceover.io/app" },
  mark: { x: 72, y: 64, size: 44 },
  wordmark: { x: 128, baseline: 98 },
  phone: { x: 760, y: 64, scale: 1.26 },
};

/** The rule-state mark (RULE_MARK's ● ◐ ○), drawn: the card's static faces carry none of the three
 *  glyphs, and resvg would render each as a missing-glyph box. */
function ruleMarkSvg(state, cx, cy, ink) {
  if (!(state in RULE_MARK)) throw new Error(`unknown rule state: ${state}`);
  const r = 3.6;
  if (state === "reached") return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${ink}"/>`;
  const ring = `<circle cx="${cx}" cy="${cy}" r="${r - 0.5}" fill="none" stroke="${ink}"/>`;
  if (state === "not-met") return ring;
  return ring + `<path d="M${cx} ${cy - r}a${r} ${r} 0 0 0 0 ${2 * r}z" fill="${ink}"/>`;
}

/** The neutral phone with Your Portfolio on it, as SVG, at 304×656 before scaling: the screen
 *  `Phone.astro` draws, redrawn for resvg from the same fixture and the same `phone.*` tokens. */
export function phoneSvg(tokens) {
  const t = (name) => tokens.get(name);
  const W = 304;
  const bezel = W * Number(t("phone-bezel-width"));
  const sw = W - 2 * bezel;
  const sh = 656 - 2 * bezel;
  // Attribute values: the token families quote their names ("Source Serif 4"), so escape them.
  const serif = esc(t("font-family-serif"));
  const sans = esc(t("font-family-sans"));
  const mono = esc(t("font-family-mono"));
  const rows = PORTFOLIO.rows
    .map((r, i) => {
      const y = 98 + i * 76;
      const pnlColor = r.pnl < 0 ? t("color-signal-negative") ?? "#A33028" : t("color-signal-positive") ?? "#14684B";
      return (
        `<rect x="12" y="${y}" width="${sw - 24}" height="64" rx="6" fill="${t("color-bg-surface")}" stroke="${t("color-border-default")}"/>` +
        `<text x="24" y="${y + 24}" font-family="${serif}" font-weight="600" font-size="12" fill="${t("color-text-primary")}">${esc(r.ticker)} <tspan font-weight="400">${esc(r.structure)}</tspan></text>` +
        `<text x="${sw - 24}" y="${y + 24}" text-anchor="end" font-family="${serif}" font-weight="600" font-size="12" fill="${pnlColor}">${esc(signedMoney(r.pnl))}</text>` +
        ruleMarkSvg(r.rule.state, 28, y + 42.5, t("color-text-primary")) +
        `<text x="37" y="${y + 46}" font-family="${sans}" font-size="11" fill="${t("color-text-primary")}">${esc(r.rule.text)}</text>`
      );
    })
    .join("");
  const tabs = ["Portfolio", "Rules", "Account"]
    .map(
      (label, i) =>
        `<text x="${(sw / 3) * (i + 0.5)}" y="${sh - 18}" text-anchor="middle" font-family="${sans}" font-size="11" fill="${i === 0 ? t("color-accent-default") : t("color-text-secondary")}">${label}</text>`,
    )
    .join("");
  return [
    `<rect width="${W}" height="656" rx="${W * Number(t("phone-radius-outer"))}" fill="${t("phone-bezel-color")}"/>`,
    `<g transform="translate(${bezel} ${bezel})">`,
    `<clipPath id="phone-screen"><rect width="${sw}" height="${sh}" rx="${W * Number(t("phone-radius-screen"))}"/></clipPath>`,
    `<g clip-path="url(#phone-screen)">`,
    `<rect width="${sw}" height="${sh}" fill="${t("color-bg-canvas")}"/>`,
    `<rect x="16" y="26" width="4" height="14" rx="1" fill="${t("color-text-primary")}"/><rect x="23" y="30" width="4" height="10" rx="1" fill="${t("color-text-primary")}" opacity="0.55"/>`,
    `<text x="35" y="39" font-family="${serif}" font-weight="600" font-size="16" fill="${t("color-text-primary")}">TwiceOver</text>`,
    `<line x1="0" y1="52.5" x2="${sw}" y2="52.5" stroke="${t("color-border-default")}"/>`,
    `<text x="12" y="80" font-family="${mono}" font-size="10" fill="${t("color-text-muted")}">${esc(`Your Portfolio · ${PORTFOLIO.broker} · synced ${PORTFOLIO.syncedAt}`)}</text>`,
    rows,
    `<rect y="${sh - 54}" width="${sw}" height="54" fill="${t("color-bg-canvas")}"/>`,
    `<line x1="0" y1="${sh - 53.5}" x2="${sw}" y2="${sh - 53.5}" stroke="${t("color-border-strong")}"/>`,
    tabs,
    `</g></g>`,
  ].join("");
}

/** The composed /app card, as SVG — diffable (gen-og-cards.test.mjs). */
export function appCardSvg(sources = loadStyleSources()) {
  const { tokens } = sources;
  const c = APP_CARD;
  const css = [
    `.word{font-family:${tokens.get("font-family-serif")};font-weight:600;font-size:34px;fill:${tokens.get("color-text-primary")}}`,
    `.o{fill:${tokens.get("color-accent-default")}}`,
    `.headline{font-family:${tokens.get("font-family-serif")};font-weight:600;font-size:60px;letter-spacing:-1.2px;fill:${tokens.get("color-text-primary")}}`,
    `.cap{font-family:${tokens.get("font-family-sans")};font-size:26px;fill:${tokens.get("color-text-secondary")}}`,
    `.foot{font-family:${tokens.get("font-family-mono")};font-size:24px;fill:${tokens.get("color-text-muted")}}`,
  ].join("\n");
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${CARD.w}" height="${CARD.h}" viewBox="0 0 ${CARD.w} ${CARD.h}">`,
    `<style>`,
    css,
    `</style>`,
    `<rect width="${CARD.w}" height="${CARD.h}" fill="${tokens.get("color-bg-canvas")}"/>`,
    markSvg(tokens, c.mark),
    `<text class="word" x="${c.wordmark.x}" y="${c.wordmark.baseline}">Twice<tspan class="o">O</tspan>ver</text>`,
    ...c.headline.lines.map((line, i) => `<text class="headline" x="${c.headline.x}" y="${c.headline.baselines[i]}">${esc(line)}</text>`),
    `<text class="cap" x="${c.caption.x}" y="${c.caption.baseline}">${esc(APP_COPY.previewCaption)}</text>`,
    `<text class="foot" x="${c.foot.x}" y="${c.foot.baseline}">${esc(c.foot.text)}</text>`,
    `<g transform="translate(${c.phone.x} ${c.phone.y}) scale(${c.phone.scale})">${phoneSvg(tokens)}</g>`,
    `</svg>`,
    ``,
  ].join("\n");
}

/* ── The site's link preview (stock-analyst-platform#4746, ADR 1200) ─────────────────────────────────
   The home page's first screen as a card: its headline, and the same Analysis card drawing. The example
   changes on known days (`example.mjs`), so a card for every one of them is drawn and committed ahead: the
   build that drops a projection names a picture that is already there. */
export const HOME_CARD = {
  mark: { x: 60, y: 60, size: 44 },
  wordmark: { x: 117, baseline: 93 },
  headline: { x: 60, baselines: [252, 319, 386], lines: ["A price and a date", "for where we think", "a stock goes next."] },
  foot: { x: 60, baseline: 562, text: "twiceover.io" },
  card: { x: 604, y: 66, w: 548, h: 488, pad: 24, title: 52 },
};

/** One site card per state the example goes through: its PNG's name, its committed SVG's, and the state. */
export const HOME_CARDS = EXAMPLE_DAYS.map((day) => {
  const example = exampleOn(day);
  const file = example.shareFile;
  return { file, svg: file.replace(`og-card-analysis-${READ_DAY}`, "analysis").replace(/\.png$/, ".svg"), example };
});

/** The composed site card, as SVG — this, not the PNG, is what the drift test compares, because PNG
 *  bytes depend on the rasteriser's build. */
export function homeCardSvg(sources = loadStyleSources(), example = EXAMPLE) {
  const { tokens } = sources;
  const t = (name) => tokens.get(name);
  const c = HOME_CARD;
  const k = c.card;
  const css = [
    `.word{font-family:${t("font-family-serif")};font-weight:600;font-size:34px;fill:${t("color-text-primary")}}`,
    `.o{fill:${t("color-accent-default")}}`,
    `.headline{font-family:${t("font-family-serif")};font-weight:600;font-size:57px;letter-spacing:-1.14px;fill:${t("color-text-primary")}}`,
    `.foot{font-family:${t("font-family-sans")};font-weight:600;font-size:28px;fill:${t("text-link")}}`,
    `.credit{font-family:${t("font-family-sans")};font-size:22px;fill:${t("color-text-secondary")}}`,
    `.ttl{font-family:${t("font-family-serif")};font-weight:600;font-size:36px;fill:${t("accent-surface-on-surface")}}`,
  ].join("\n");
  const { w, h } = PLACES.share;
  const drawing = outlookPictureSvg("share", pictureOf(example)).replace("<svg ", `<svg x="${k.pad}" y="${k.h - k.pad - h}" width="${w}" height="${h}" `);
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${CARD.w}" height="${CARD.h}" viewBox="0 0 ${CARD.w} ${CARD.h}">`,
    `<style>`,
    css,
    chartStylesheet(sources),
    `</style>`,
    `<rect width="${CARD.w}" height="${CARD.h}" fill="${t("color-bg-canvas")}"/>`,
    markSvg(tokens, c.mark),
    `<text class="word" x="${c.wordmark.x}" y="${c.wordmark.baseline}">Twice<tspan class="o">O</tspan>ver</text>`,
    ...c.headline.lines.map((line, i) => `<text class="headline" x="${c.headline.x}" y="${c.headline.baselines[i]}">${esc(line)}</text>`),
    `<text class="foot" x="${c.foot.x}" y="${c.foot.baseline}">${esc(c.foot.text)}</text>`,
    `<g transform="translate(${k.x} ${k.y}) rotate(-1.5 ${k.w / 2} ${k.h / 2})">`,
    `<rect width="${k.w}" height="${k.h}" rx="16" fill="${t("accent-surface-container")}" stroke="${t("accent-surface-border")}" stroke-width="1.5"/>`,
    `<text class="ttl" x="${k.pad}" y="${k.title}">${esc(ANALYSIS_TITLE)}</text>`,
    drawing,
    `</g>`,
    `<text class="credit" x="1140" y="604" text-anchor="end">${esc(DATA_CREDIT)}</text>`,
    `</svg>`,
    ``,
  ].join("\n");
}

/* ── Rendering ───────────────────────────────────────────────────────────────────────────────── */

const FONT_DIR = join(root, "scripts/og-fonts");

/**
 * The faces the cards render with, named rather than globbed.
 *
 * A missing face is the quietest failure in this whole script: resvg does not error, it falls back,
 * and the wordmark or the figures reflow into whatever else is loaded. Measured — deleting
 * `source-serif-4-600.ttf` re-rendered a card at 45,933 bytes instead of 48,390 with an exit code of 0.
 * Globbing the directory could not see that; naming the four can.
 */
export const REQUIRED_FACES = [
  "source-serif-4-600.ttf",
  "source-sans-3-400.ttf",
  "source-sans-3-600.ttf",
  "source-code-pro-400.ttf",
];

async function renderPng(svg, width = CARD.w) {
  // Imported here rather than at module scope: everything above this line is pure string work, and
  // the tests exercise all of it. Loading the rasteriser's native binding to assert on an SVG would
  // make the whole suite depend on a platform binary it never uses.
  const { Resvg } = await import("@resvg/resvg-js");
  const present = new Set(readdirSync(FONT_DIR).filter((f) => f.endsWith(".ttf")));
  const missing = REQUIRED_FACES.filter((f) => !present.has(f));
  if (missing.length > 0) {
    throw new Error(`${FONT_DIR} is missing ${missing.join(", ")} — run scripts/og-fonts/instance-faces.py`);
  }
  const fontFiles = REQUIRED_FACES.map((f) => join(FONT_DIR, f));
  return new Resvg(svg, {
    fitTo: { mode: "width", value: width },
    font: { loadSystemFonts: false, fontFiles, defaultFontFamily: "Source Sans 3" },
  })
    .render()
    .asPng();
}

async function main() {
  const sources = loadStyleSources();
  mkdirSync(join(root, "scripts/og-cards"), { recursive: true });

  const cards = [...HOME_CARDS.map((card) => [card, homeCardSvg(sources, card.example)]), [APP_CARD, appCardSvg(sources)]];
  for (const [card, svg] of cards) {
    writeFileSync(join(root, "scripts/og-cards", card.svg), svg);
    const png = await renderPng(svg);
    writeFileSync(join(root, "public", card.file), png);
    console.log(`public/${card.file}  ${CARD.w}×${CARD.h}, ${png.length} bytes`);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
