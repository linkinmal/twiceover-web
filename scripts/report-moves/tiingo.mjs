/**
 * The one place this repository reads prices. The key travels in the Authorization header only. The logs are public,
 * so no key, no price and none of the vendor's text reaches one: every error here is worded by us, because a thrown
 * message can quote the header or the body it failed on (Security's K1, stock-analyst-platform#4766).
 */
import { isDay } from "../../src/analysis/time.mjs";

/** A reason that is safe to print. Any other error is told by its type and place, never its message. */
export class Refusal extends Error {}
export const reasonOf = (e) => (e instanceof Refusal ? e.message : `unexpected ${e?.name} at ${e?.stack?.match(/[\w.-]+\.mjs:\d+/)?.[0]}`);

/**
 * @returns {Promise<Record<string, { close: number, splitFactor: number }>>} by day: the price as traded, and the
 *   split that took effect that session (1 if none)
 */
export async function sessionBars(ticker, start, end, { token, fetch }) {
  let res;
  let bars;
  try {
    res = await fetch(`https://api.tiingo.com/tiingo/daily/${ticker}/prices?startDate=${start}&endDate=${end}`, {
      headers: { Authorization: `Token ${token}` },
      redirect: "error",
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    throw new Refusal(`Tiingo could not be reached for ${ticker}`);
  }
  if (!res.ok) throw new Refusal(`Tiingo answered HTTP ${res.status} for ${ticker}`);
  try {
    bars = await res.json();
  } catch {
    throw new Refusal(`Tiingo's answer for ${ticker} is not JSON`);
  }
  if (!Array.isArray(bars) || !bars.length) throw new Refusal(`Tiingo has no bars for ${ticker} in that window`);
  const out = {};
  for (const b of bars) {
    const day = typeof b?.date === "string" ? b.date.slice(0, 10) : null;
    const usable = isDay(day) && ["close", "splitFactor"].every((f) => Number.isFinite(b[f]) && b[f] > 0);
    if (!usable) throw new Refusal(`Tiingo sent a bar for ${ticker} with no usable date, close or split factor`);
    if (day in out) throw new Refusal(`Tiingo sent ${day} twice for ${ticker}`);
    out[day] = b;
  }
  return out;
}
