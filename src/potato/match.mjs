/**
 * The match at the top of twiceover.io/potato: somebody famous against a potato that says nothing will change
 * (stock-analyst-platform#3046). Pure functions of matches.json. Lifted from the approved design,
 * ai-team/growth/assets/character/potato-page-match in stock-analyst-platform; the facts behind each match are in
 * ai-team/growth/potato-versus.md there. README, "Short addresses", says how a match is added.
 *
 * The first match in the list is drawn whole and every later one is a row under it. The score is counted from
 * `rounds`, never typed. Whatever the file could say wrong is refused by `parseMatches`, which fails the build.
 */
import { z } from "zod";
import D from "./match-drawings.json" with { type: "json" };

const INK = "#1B1722", PLATE = "#FFF7E4";
/** The opponents that are drawn: those with all three faces. */
const DRAWINGS = Object.keys(D).filter((k) => k.endsWith("Lost")).map((k) => k.slice(0, -"Lost".length)).filter((k) => D[`${k}Won`] && D[`${k}Drew`]);

/** A figure as printed ("3.4%", "$7,431") as a number, or null when it is not one ("20 of 21"). */
const number = (s) => (/^[-−]?\$?\d[\d,]*(?:\.\d+)?%?$/.test(s) ? Number(s.replace("−", "-").replace(/[$,%]/g, "")) : null);
/** Who the printed figures say was closer to the result, or null when they cannot say. */
function closer({ said, result }) {
  const [them, potato, end] = [said.them[0], said.potato[0], result?.[1] ?? ""].map(number);
  if (them === null || potato === null || end === null) return null;
  const by = Math.abs(them - end) - Math.abs(potato - end);
  return Math.abs(by) < 1e-9 ? "draw" : by < 0 ? "them" : "potato";
}

const words = z.string().trim().min(1);
/** What stands on a plinth: the figure and the line under it, each no longer than the plinth is wide. */
const plinth = z.tuple([words.max(8), words.max(24)]);

const MatchSchema = z
  .object({
    id: words,
    them: words,
    drawing: z.enum(DRAWINGS),
    headline: words,
    about: words,
    said: z.object({ them: plinth, potato: plinth }).strict(),
    // The band under the picture. Left out where the figures on the plinths are the result.
    result: z.tuple([words, words]).optional(),
    rounds: z.record(z.string().regex(/^\d{4}$/, "a round is a year"), z.enum(["them", "potato", "draw"])),
    // The potato's half is known the day a match ends; `them` waits until the opponent has said.
    next: z.object({ when: words, them: words.optional(), potato: words }).strict().optional(),
  })
  .strict()
  .superRefine((m, ctx) => {
    const no = (message) => ctx.addIssue({ code: z.ZodIssueCode.custom, message: `${m.id}: ${message}` });
    const years = Object.keys(m.rounds).map(Number).sort((a, b) => a - b);
    if (years.length === 0) return no("no round");
    // A year left out would make the score a chosen few.
    for (let y = years[0]; y < years.at(-1); y++) if (!years.includes(y)) no(`${y} is missing from its rounds`);
    // The headline is typed and the picture is counted, so they are held to each other.
    const says = /\bpotato beat\b/i.test(m.headline) ? "potato" : /\bbeat (?:a|the) potato\b/i.test(m.headline) ? "them" : "draw";
    const last = m.rounds[years.at(-1)];
    if (says !== last) no(`its headline reads as "${says}" and its last round, ${years.at(-1)}, is "${last}" ("A potato beat …", "… beat a potato", or neither for a draw)`);
    // What a reader gets who does the sum from the picture.
    const sum = closer(m);
    if (sum && sum !== last) no(`its figures ${m.said.them[0]} and ${m.said.potato[0]} against ${m.result[1]} make ${years.at(-1)} "${sum}", and its rounds say "${last}"`);
  });

const MatchesSchema = z
  .object({ matches: z.array(MatchSchema).min(1) })
  .strict()
  .superRefine(({ matches }, ctx) => {
    // A new year goes in the opponent's own `rounds`: a second entry would show it two scores.
    for (const key of ["id", "them"]) {
      const all = matches.map((m) => m[key].toLowerCase()), twice = matches.find((m, i) => all.indexOf(all[i]) < i);
      if (twice) ctx.addIssue({ code: z.ZodIssueCode.custom, message: `two matches have the same ${key}, "${twice[key]}"` });
    }
  });

/** The matches of a data file, or an error that says what is wrong with it. */
export function parseMatches(data) {
  const read = MatchesSchema.safeParse(data);
  if (!read.success) throw new Error(`src/potato/matches.json: ${read.error.issues.map((i) => `${i.path.join(".")} ${i.message}`.trim()).join("; ")}`);
  return read.data.matches;
}

const esc = (s) => s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll('"', "&quot;");

/** Oldest first: [["2016", "potato"], …]. */
const roundsOf = (m) => Object.entries(m.rounds).sort(([a], [b]) => a - b);

export function score(m) {
  const rounds = roundsOf(m), n = (who) => rounds.filter(([, r]) => r === who).length;
  return { them: n("them"), potato: n("potato"), draws: n("draw"), since: rounds[0][0], last: rounds.at(-1)[1] };
}

/** "The Fed 6,", "the potato 3" and "2 draws, since 2016". */
export function scoreWords(m) {
  const s = score(m), draws = s.draws && `${s.draws} draw${s.draws > 1 ? "s" : ""}`;
  return [`${m.them} ${s.them},`, `the potato ${s.potato}`, [draws, `${roundsOf(m).length === 1 ? "in" : "since"} ${s.since}`].filter(Boolean).join(", ")];
}

// ── The picture ──────────────────────────────────────────────────────────────
const W = 360, H = 236, K = 0.36;
const text = (x, y, size, s, more) => `<text x="${x}" y="${y}" text-anchor="middle" font-size="${size}" fill="${INK}" ${more}>${esc(s)}</text>`;
const step = (x, h, [figure, note]) => {
  const y = H - h, m = x + 85;
  return `<path d="M${x + 6} ${y + 1}Q${m} ${y - 2} ${x + 163} ${y + 1}Q${x + 170} ${y + 1} ${x + 169} ${y + 9}L${x + 170} ${H + 20}H${x + 1}L${x} ${y + 9}Q${x} ${y + 2} ${x + 6} ${y + 1}Z" fill="${PLATE}" stroke="${INK}" stroke-width="4"/>`
    + text(m, y + 39, 38, figure, 'class="pt-fig"') + text(m, y + 58, 14, note, 'font-weight="600"');
};
/** By who was closer in the last round: how high each stands, and the opponent's face. The potato's never changes. */
const STAND = {
  them: { them: 90, potato: 68, face: "Won" },
  potato: { them: 68, potato: 90, face: "Lost" },
  draw: { them: 78, potato: 78, face: "Drew" },
};
export function matchScene(m) {
  const { them, potato, face } = STAND[score(m).last];
  const alt = esc(`${m.them}: ${m.said.them.join(", ")}. The potato: ${m.said.potato.join(", ")}`);
  return `<svg class="pt-match-scene" viewBox="0 0 ${W} ${H}" role="img" aria-label="${alt}"><g stroke-linejoin="round" stroke-linecap="round">`
    + step(182, potato, m.said.potato) + step(8, them, m.said.them)
    + `<g transform="translate(93 ${H - them - 1}) scale(${K})">${D[m.drawing + face]}</g>`
    + `<g transform="translate(267 ${H - potato + 5}) scale(${K})">${D.potato}</g></g></svg>`;
}

// ── The strip: one mark a round, losses the same size as wins ────────────────
const MARK = {
  potato: `<ellipse cx="14" cy="14" rx="8.6" ry="11" transform="rotate(14 14 14)" fill="#C98F4E" stroke="${INK}" stroke-width="2.4"/><circle cx="11.5" cy="13" r="1.4" fill="${INK}"/><circle cx="17" cy="13" r="1.4" fill="${INK}"/>`,
  them: `<path d="M3.5 11.5 14 4l10.5 7.5Z" fill="#D9DEE8" stroke="${INK}" stroke-width="2.4"/><path d="M4.5 24h19M7.5 13v9M14 13v9M20.5 13v9" fill="none" stroke="${INK}" stroke-width="2.6"/>`,
  draw: `<path d="M8 11.5h12M8 17.5h12" stroke="${INK}" stroke-width="2.8"/>`,
};
const strip = (m) => {
  const went = { them: esc(m.them), potato: "the potato", draw: "a draw" };
  // Safari stops calling a list with no markers a list, unless it is told.
  return `<ol class="pt-rounds" role="list">${roundsOf(m).map(([year, who]) =>
    `<li><svg viewBox="0 0 28 28" aria-hidden="true"><g stroke-linejoin="round" stroke-linecap="round">${MARK[who]}</g></svg><span class="visually-hidden">${year}: ${went[who]}</span><span aria-hidden="true">’${year.slice(2)}</span></li>`).join("")}</ol>`;
};

const RULE = '<p class="pt-rule"><span>The potato says nothing will change.</span> <span>Whoever was closer wins.</span></p>';
const board = (m, tag, rule = "") => {
  const [them, potato, more] = scoreWords(m), { next } = m;
  // The hidden full stop: read aloud, the score and the draws are two sentences.
  return `<${tag} class="pt-score"><b><span>${esc(them)}</span> <span>${potato}<span class="visually-hidden">.</span></span></b> <span>${more}</span></${tag}>${roundsOf(m).length > 1 ? strip(m) : ""}${rule}`
    + (next ? `<p class="pt-next"><b>Next match: ${esc(next.when)}.</b> <span>${esc(next.them ? `${m.them} says ${next.them}, the potato says ${next.potato}.` : `The potato says ${next.potato}.`)}</span></p>` : "");
};

/** The page's first section, from the data file. */
export function matchSection(data) {
  const [m, ...others] = parseMatches(data);
  return `<section class="pt-wall pt-match"><div class="pt-col">
<div class="pt-top"><a class="pt-brand" href="/">TwiceOver</a><a class="pt-jump" href="#entry-ticker">Try your stock ↓</a></div>
<h1>${esc(m.headline)}</h1>
<p class="pt-who">${esc(m.about)}</p>
${matchScene(m)}</div>
${m.result ? `<p class="pt-result">${esc(m.result[0])} <b>${esc(m.result[1])}</b></p>` : ""}
<div class="pt-board"><div class="pt-col">${board(m, "h2", RULE)}
${others.length ? `<ul class="pt-others">${others.map((o) => `<li>${board(o, "h3")}</li>`).join("")}</ul>` : ""}</div></div></section>`;
}
