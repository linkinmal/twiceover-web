/**
 * index — the rows of the blog's search data module (ADR 1197 Decision 2). Pure. Its two sources are the
 * published posts and the games and tools, and no other, so what no page shows cannot be searched.
 *
 * A row: `u` address, `t` title, `d` New York date, `k` post, game or tool, `c` topic, `s` declared symbols,
 * `m` the words a query matches: title, description, `##` headings, topic label, terms, and each declared
 * symbol with its SEC name. No body text.
 */
import { toNewYorkIso } from "../format.mjs";
import { TOPIC_LABELS } from "../labels.mjs";
import { parsePublishTime } from "../publish.mjs";
import { companyWords, words } from "./match.mjs";

const headings = (body) => [...String(body ?? "").matchAll(/^##[ \t]+(.+)$/gm)].map((m) => m[1]);
const matchText = (parts) => [...new Set(parts.flatMap((p) => (Array.isArray(p) ? p : words(p))))].join(" ");

/**
 * @param {object} a
 * @param {{id: string, body?: string, data: {title: string, description: string, publishAt: string, topic: string, stocks?: string[], terms?: string[]}}[]} a.posts published posts only
 * @param {{path: string, kind: "game"|"tool", title: string, description: string, topic: string, updatedAt: string, terms?: string[]}[]} a.playables
 * @param {[string, string][]} a.symbols the committed symbol index
 * @returns {{u: string, t: string, d: string, k: string, c: string, s: string[], m: string}[]} newest first
 */
export function buildRows({ posts, playables, symbols }) {
  const names = new Map(symbols);
  const row = (u, k, time, data, extra = []) => {
    const s = data.stocks ?? [];
    return {
      at: parsePublishTime(time),
      row: {
        u,
        t: data.title,
        d: toNewYorkIso(time).slice(0, 10),
        k,
        c: data.topic,
        s,
        m: matchText([data.title, data.description, TOPIC_LABELS[data.topic], ...extra, ...(data.terms ?? []), ...s, ...s.map((x) => companyWords(names.get(x)))]),
      },
    };
  };
  return [
    ...posts.map((p) => row(`/blog/${p.id}`, "post", p.data.publishAt, p.data, headings(p.body))),
    ...playables.map((p) => row(p.path, p.kind, p.updatedAt, p)),
  ]
    .sort((a, b) => b.at - a.at || (a.row.u < b.row.u ? -1 : 1))
    .map((x) => x.row);
}
