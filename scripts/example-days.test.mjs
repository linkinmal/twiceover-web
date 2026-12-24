/**
 * The whole site, built as the days ahead will build it (stock-analyst-platform#4746). The home page changes by
 * date with nobody watching, and the same build publishes the blog: a day this cannot build, or a page a gate
 * refuses, would stop both. So each day the example changes is built and gated now.
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { JSDOM } from "jsdom";
import { beforeAll, describe, expect, it } from "vitest";

import { oneBuildAtATime } from "../ci/one-build.mjs";
import { exampleOn } from "../src/charts/site-fixture.mjs";

const root = new URL("..", import.meta.url).pathname;
const run = (args, env) => spawnSync(process.execPath, args, { cwd: root, env: { ...process.env, ...env }, encoding: "utf8", timeout: 120000 });

function build(day) {
  const out = mkdtempSync(join(tmpdir(), "example-day-"));
  return oneBuildAtATime(root, () => {
    for (const script of ["scripts/build-tokens.mjs", "scripts/build-blog-scripts.mjs"]) {
      const r = run([script]);
      if (r.status !== 0) throw new Error(r.stderr);
    }
    const r = run([join(root, "node_modules/astro/astro.js"), "build", "--outDir", out], { EXAMPLE_DAY: day });
    if (r.status !== 0) throw new Error(`astro build for ${day} failed:\n${r.stdout}\n${r.stderr}`);
    return out;
  });
}

const page = (dir, p) => new JSDOM(readFileSync(join(dir, p), "utf8")).window.document;
/** What a reader is told: the text and the labels read aloud. */
const told = (doc) => [doc.body.textContent, ...[...doc.querySelectorAll("[aria-label]")].map((e) => e.getAttribute("aria-label"))].join(" \n ");
const all = (doc, selector) => [...doc.querySelectorAll(selector)].map((e) => e.textContent.replace(/\s+/g, " ").trim());

const DAYS = ["2027-01-04", "2027-03-23", "2027-06-22"];
const built = {};
beforeAll(() => {
  for (const day of DAYS) built[day] = build(day);
}, 300000);

describe.each(DAYS)("the build of %s", (day) => {
  const example = exampleOn(day);

  it("passes the gates that read a built folder", () => {
    for (const gate of ["ci/check-content.mjs", "ci/check-entry-box.mjs"]) {
      const r = run([join(root, gate), "--dist", built[day]]);
      expect.soft(r.status, `${gate}\n${r.stdout}${r.stderr}`).toBe(0);
    }
  }, 60000);

  it("names that day's link picture, which is there, and leaves the first one where shared links find it", () => {
    for (const p of ["index.html", "pricing/index.html"]) {
      expect.soft(page(built[day], p).querySelector('meta[property="og:image"]').content, p).toBe(`https://twiceover.io/${example.shareFile}`);
    }
    expect.soft(existsSync(join(built[day], example.shareFile))).toBe(true);
    expect.soft(existsSync(join(built[day], "og-card-analysis-2026-12-18.png"))).toBe(true);
  });

  it("shows no price, range or TODAY for a date that has arrived, on the home page or /app", () => {
    const left = exampleOn("2026-12-24").horizons.filter((h) => !example.horizons.some((e) => e.horizon === h.horizon));
    for (const p of ["index.html", "app/index.html"]) {
      const words = told(page(built[day], p)).replaceAll(example.caption, "");
      expect.soft(words, `${p}: the caption stands`).not.toBe(told(page(built[day], p)));
      for (const h of left) expect.soft(words, `${p}: $${h.price}`).not.toContain(`$${h.price}`);
      for (const t of ["±5.5%", "TODAY", "· · ·", "Jan 5", "JAN 5"]) expect.soft(words, `${p}: ${t}`).not.toContain(t);
    }
  });

  it("states the starting price where the first projection stood, and one column or box per price left", () => {
    const home = page(built[day], "index.html");
    const prices = example.horizons.map((h) => `$${h.price}`);
    expect.soft(all(home, ".proof__hz-v")).toEqual(["$328.73", ...prices.map((p) => `${p}.00`)]);
    expect.soft(all(home, ".phone__horizon-price")).toEqual(prices);
    expect.soft(all(home, ".proof__band-note")).toEqual(["Example, Dec 18", "Example, Dec 18"]);
    expect.soft(all(home, ".proof__chartcap")).toEqual([]);
    expect.soft(all(home, "figcaption").at(-1)).toBe("Any US-listed stock's analysis, opening with its projected prices");
    expect.soft(all(page(built[day], "app/index.html"), ".app-block__example")).toEqual([example.caption.replace("\u00a0", " ")]);
  });

  it("boxes the projected prices in the band only while there is one to show", () => {
    const home = page(built[day], "index.html");
    // The band is drawn twice for its loop.
    expect.soft(home.querySelectorAll(".band-mini--ok")).toHaveLength(example.horizons.length ? 2 : 0);
    expect.soft(all(home, ".band__cell-name").filter((n) => n.startsWith("Projected prices")), "the section stays").toHaveLength(2);
  });

  // A change to a template's shape can make Astro drop every space between a card's words ("on X:Apple"),
  // and no figure or gate notices.
  it("keeps the space between a band card's words", () => {
    for (const p of ["index.html", "how-our-analysis-works/index.html"]) {
      const doc = page(built[day], p);
      const after = [...doc.querySelectorAll(".band-mini .narr strong")].map((e) => e.nextSibling?.textContent ?? "");
      const before = [...doc.querySelectorAll(".band-mini .narr .src, .band-mini .narr--news .sub, .band-mini .chip-pair em")].map((e) => e.previousSibling?.textContent ?? "");
      expect.soft(after.length, `${p}: something to read`).toBeGreaterThan(0);
      expect.soft(before.length, `${p}: something to read`).toBeGreaterThan(0);
      for (const text of after) expect.soft(text, `${p}: after the bold words`).toMatch(/^\s/);
      for (const text of before) expect.soft(text, `${p}: before the source or median`).toMatch(/\s$/);
    }
  });

  it("leaves the explainer's made-up pictures as they are, TODAY included", () => {
    const body = (dir) => page(dir, "how-our-analysis-works/index.html").body.innerHTML;
    expect.soft(body(built[day])).toContain(">TODAY<");
    expect.soft(body(built[day]) === body(built[DAYS[0]]), "the same on every day").toBe(true);
  });
});
