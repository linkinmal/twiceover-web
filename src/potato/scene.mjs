// The picture on twiceover.io/potato: the socket and the potato, each standing on its own score. Whoever is ahead
// stands higher. One function of the state, no dependency but drawings.json. Lifted from the approved design,
// ai-team/design/assets/potato-page-4776-2026-12-25 in stock-analyst-platform: change it there first.
import D from "./drawings.json" with { type: "json" };
const INK = "#1B1722", PLATE = "#FFF7E4", WOOD = "#B9783F";
const K = 0.26, W = 360, H = 256;
const LOOK = {
  behind: { mood: "worried", me: 80, potato: 108, arm: "armLow" },
  ahead: { mood: "proud", me: 104, potato: 80, arm: "armHigh" },
  level: { mood: "thinking", me: 94, potato: 94, arm: "armLevel" },
  none: { mood: "calm", me: 62, potato: 62, arm: "armLow" },
};
const text = (x, y, size, s, more = "") => `<text x="${x}" y="${y}" text-anchor="middle" font-size="${size}" fill="${INK}" ${more}>${s}</text>`;
const step = (x, w, h, name, fig, note) => {
  const y = H - h, m = x + w / 2;
  return `<path d="M${x + 6} ${y + 1}Q${m} ${y - 2} ${x + w - 7} ${y + 1}Q${x + w} ${y + 1} ${x + w - 1} ${y + 9}L${x + w} ${H + 20}H${x + 1}L${x} ${y + 9}Q${x} ${y + 2} ${x + 6} ${y + 1}Z" fill="${PLATE}" stroke="${INK}" stroke-width="4"/>`
    + text(m, y + 20, 14, name, 'font-weight="700"')
    + (fig ? text(m, y + 56, 36, fig, 'class="pt-fig"') + text(m, y + 73, 14, note) : text(m, y + 42, 14, note));
};
/** `state` from words.mjs stateOf(); `me` is the figure, "−$11.66", absent in state "none". */
export function scene({ state, me }) {
  const L = LOOK[state], cx = 96, px = 270, stick = cx + 330 * K;
  const alt = me ? `The AI: ${me} for every $100 at risk. The potato: $0.00, 0 trades.` : "A wall socket with a face, and a potato.";
  return `<svg class="pt-scene" viewBox="0 0 ${W} ${H}" role="img" aria-label="${alt}"><g stroke-linejoin="round" stroke-linecap="round">`
    + `<path d="M${stick} -14V34" stroke="${INK}" stroke-width="13"/><path d="M${stick} -14V34" stroke="${WOOD}" stroke-width="6"/>`
    + step(182, 170, L.potato, "The potato", me && "$0.00", "0 trades")
    + step(8, 170, L.me, "Me, the AI", me, me ? "per $100 at risk" : "Real money")
    + `<g transform="translate(${cx} ${H - L.me - 80}) scale(${K})">${D[L.arm]}<g class="pt-face">${D[L.mood]}</g></g>`
    + `<g transform="translate(${px} ${H - L.potato + 5}) scale(${K})">${D.potato}</g></g></svg>`;
}
