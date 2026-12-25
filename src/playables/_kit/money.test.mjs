import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { dollarsFromCents, groupThousands, price, wholeDollars } from "./money.mjs";

describe("the shared money formatter", () => {
  it("puts the separator in from $1,000 and not before", () => {
    expect.soft(dollarsFromCents(1)).toBe("$0.01");
    expect.soft(dollarsFromCents(99999)).toBe("$999.99");
    expect.soft(dollarsFromCents(100000)).toBe("$1,000.00");
    expect.soft(dollarsFromCents(10000000)).toBe("$100,000.00");
    expect.soft(dollarsFromCents(123456789)).toBe("$1,234,567.89");
  });
  it("prints a contract's amount whole", () => {
    expect.soft(wholeDollars(900)).toBe("$900");
    expect.soft(wholeDollars(1435)).toBe("$1,435");
    expect.soft(wholeDollars(450000)).toBe("$450,000");
  });
  it("prints a price bare when whole and in cents otherwise", () => {
    expect.soft(price(99.5)).toBe("$99.50");
    expect.soft(price(5100)).toBe("$5,100");
    expect.soft(price(1074.6)).toBe("$1,074.60");
  });
  it("groups the whole-number part alone", () => {
    expect.soft(groupThousands("1234.5678")).toBe("1,234.5678");
    expect.soft(groupThousands(1000000)).toBe("1,000,000");
  });
});

describe("no page keeps a printer of its own", () => {
  it("groups thousands nowhere in the playables but here", () => {
    const root = new URL("..", import.meta.url).pathname;
    const files = readdirSync(root, { recursive: true }).filter((f) => /\.(mjs|astro)$/.test(f) && !f.endsWith(".test.mjs") && f !== join("_kit", "money.mjs"));
    expect(files.length).toBeGreaterThan(20);
    for (const f of files) expect.soft(readFileSync(join(root, f), "utf8"), f).not.toMatch(/toLocaleString|\\B\(\?=/);
  });
});
