/**
 * The share image of /book, one per day of the score: /og-card-book-YYYY-MM-DD.png (stock-analyst-platform#4707).
 * Drawn at build from the data file cut at that day, so its figures are the page's, an old link still resolves and
 * nothing is committed. Before the switch /book shows no score, so this route builds nothing.
 */
import { join } from "node:path";
import { Resvg } from "@resvg/resvg-js";
import data from "../data/book.json";
import { parseBook } from "../book/record.mjs";
import { shareSvg } from "../book/art.mjs";

// resvg cannot read the site's woff2 files: these are the static faces the other cards are drawn with.
const FONTS = ["source-sans-3-400.ttf", "source-sans-3-600.ttf", "source-serif-4-600.ttf"];

export function getStaticPaths() {
  const book = parseBook(data);
  if (book.sameDayFrom == null) return [];
  return (book.score ?? []).map((point, i) => ({ params: { date: point.date }, props: { opened: book.opened, score: book.score.slice(0, i + 1) } }));
}

export function GET({ props }) {
  const fontFiles = FONTS.map((f) => join(process.cwd(), "scripts/og-fonts", f));
  const png = new Resvg(shareSvg(props), { font: { fontFiles, loadSystemFonts: false, defaultFontFamily: "Source Sans 3" } }).render().asPng();
  return new Response(png, { headers: { "Content-Type": "image/png" } });
}
