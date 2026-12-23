/**
 * The stock pages' share images (stock-analyst-platform#4594): one per stock, drawn at build from its record, with
 * the dated price line and no projection, and a neutral one for the index. Never the site's default card, which
 * shows projected prices. resvg reads the same font files as the other cards (scripts/gen-og-cards.mjs).
 */
import { join } from "node:path";
import { neutralShareSvg, shareSvg } from "./art.mjs";

export const INDEX_SHARE_IMAGE = "/analysis-share/index.png";
export const shareImagePath = (ticker) => `/analysis-share/${ticker.toLowerCase()}.png`;

const FACES = ["source-serif-4-600.ttf", "source-sans-3-400.ttf", "source-sans-3-600.ttf", "source-code-pro-400.ttf"];

export async function png(svg, root = process.cwd()) {
  const { Resvg } = await import("@resvg/resvg-js");
  const fontFiles = FACES.map((f) => join(root, "scripts/og-fonts", f));
  return new Resvg(svg, { fitTo: { mode: "width", value: 1200 }, font: { loadSystemFonts: false, fontFiles, defaultFontFamily: "Source Sans 3" } }).render().asPng();
}

export const stockSvg = (record) => shareSvg(record, record.credits[0].text);
export { neutralShareSvg };
