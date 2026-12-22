// /analysis-share/<ticker>.png and index.png (stock-analyst-platform#4594), drawn at build. A build that publishes
// no stock page draws none.
import { loadRecords } from "../../analysis/records.mjs";
import { neutralShareSvg, png, stockSvg } from "../../analysis/share.mjs";

export function getStaticPaths() {
  const records = loadRecords();
  if (!records.length) return [];
  return [
    { params: { name: "index" }, props: {} },
    ...records.map((record) => ({ params: { name: record.ticker.toLowerCase() }, props: { record } })),
  ];
}

export async function GET({ props }) {
  return new Response(await png(props.record ? stockSvg(props.record) : neutralShareSvg()), { headers: { "Content-Type": "image/png" } });
}
