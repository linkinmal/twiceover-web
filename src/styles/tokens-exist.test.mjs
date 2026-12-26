/**
 * A `var(--…)` whose token is defined nowhere voids its whole declaration, silently: the head of "How our analysis
 * works" stood without padding from October to December 2026 for one spacing step that does not exist
 * (stock-analyst-platform#4727).
 */
import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";

const files = readdirSync(new URL("..", import.meta.url), { recursive: true }).filter((f) => /\.(css|astro)$/.test(f));
const text = files.map((f) => [f, readFileSync(new URL(`../${f}`, import.meta.url), "utf8")]);
const defined = new Set(text.flatMap(([, s]) => [...s.matchAll(/(--space-\d+)\s*:/g)].map((m) => m[1])));

describe("spacing tokens", () => {
  it("are all defined, wherever one is used", () => {
    expect.soft(defined.size).toBeGreaterThan(5);
    const missing = text.flatMap(([f, s]) => [...s.matchAll(/var\((--space-\d+)\)/g)].filter((m) => !defined.has(m[1])).map((m) => `${f}: ${m[1]}`));
    expect(missing).toEqual([]);
  });
});
