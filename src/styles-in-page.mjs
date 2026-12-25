/**
 * Every page carries its own styles (stock-analyst-platform#4368).
 *
 * For some seconds after a deploy one reader's requests can be answered by two releases (Cloudflare, "Version skew":
 * it applies to a deploy at 100% too). A page that only names `/_astro/<name>.<hash>.css` then asks a release that has
 * no file of that name, gets a 404 and shows with no styles. A page that holds its styles comes from one release whole.
 *
 * The file stays linked beside them, for print alone, so a browser still asks for it but never waits for it and loses
 * nothing if it is missing. That request is the site's browser count (worker/index.js isStylesheetLoad, #4704).
 *
 * Runs as the build's last step on the built HTML, so every gate and every test build reads what ships.
 */
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const SHEET = /<link rel="stylesheet" href="(\/_astro\/[^"]+\.css)">/g;

/** The page with each stylesheet link replaced by its text and a print link. `readSheet(href)` returns the CSS. */
export function withStylesInPage(html, readSheet) {
  return html.replace(SHEET, (_link, href) => {
    const css = readSheet(href);
    if (/<\/style/i.test(css)) throw new Error(`${href} holds "</style", which would end the page's styles early`);
    if (/url\((?!["']?(?:\/|data:|#))|@import/i.test(css)) throw new Error(`${href} names a file by a relative address or @import, which a page would resolve against its own address`);
    return `<style data-sheet="${href}">${css}</style><link rel="stylesheet" href="${href}" media="print">`;
  });
}

/** A page is whole when it holds its styles and waits for no stylesheet. */
export function carriesItsStyles(html) {
  const waits = (html.match(/<link\b[^>]*>/gi) ?? []).some((tag) => /\brel=["']?stylesheet/i.test(tag) && !/\bmedia="print"/.test(tag));
  return html.includes("<style data-sheet=") && !waits;
}

export function stylesInPage() {
  return {
    name: "styles-in-page",
    hooks: {
      "astro:build:done": ({ dir, logger }) => {
        const dist = fileURLToPath(dir);
        const sheets = new Map();
        const readSheet = (href) => {
          if (!sheets.has(href)) sheets.set(href, readFileSync(join(dist, href), "utf8"));
          return sheets.get(href);
        };
        const pages = readdirSync(dist, { recursive: true }).filter((f) => f.endsWith(".html"));
        for (const page of pages) {
          const html = withStylesInPage(readFileSync(join(dist, page), "utf8"), readSheet);
          // A link the pattern above did not recognise would leave one page open to the fault, unseen.
          if (!carriesItsStyles(html)) throw new Error(`${page} does not carry its own styles`);
          writeFileSync(join(dist, page), html);
        }
        logger.info(`${pages.length} pages carry their own styles`);
      },
    },
  };
}
