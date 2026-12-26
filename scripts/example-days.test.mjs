/**
 * The whole site, built as the days ahead will build it (stock-analyst-platform#4746). The home page changes by
 * date with nobody watching, and the same build publishes the blog: a day this cannot build, or a page a gate
 * refuses, would stop both. So each day the example changes is built and gated now.
 */
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { JSDOM } from "jsdom";
import { beforeAll, describe, expect, it } from "vitest";

import { oneBuildAtATime, runNode } from "../ci/one-build.mjs";
import { leavesOn } from "../src/charts/example.mjs";
import { ANALYSIS_TITLE, EXAMPLE_DAYS, exampleOn, money, READ_DAY, READ_DAY_WORDS, SPOT } from "../src/charts/site-fixture.mjs";
import READ from "../src/data/home-read.json" with { type: "json" };

const root = new URL("..", import.meta.url).pathname;
const run = (args, env) => runNode(args, { cwd: root, env: { ...process.env, ...env }, timeout: 120000 });

function build(day) {
  const out = mkdtempSync(join(tmpdir(), "example-day-"));
  return oneBuildAtATime(root, async () => {
    for (const script of ["scripts/build-tokens.mjs", "scripts/build-blog-scripts.mjs"]) {
      const r = await run([script]);
      if (r.status !== 0) throw new Error(r.stderr);
    }
    const r = await run([join(root, "node_modules/astro/astro.js"), "build", "--outDir", out], { EXAMPLE_DAY: day });
    if (r.status !== 0) throw new Error(`astro build for ${day} failed:\n${r.stdout}\n${r.stderr}`);
    return out;
  });
}

const page = (dir, p) => new JSDOM(readFileSync(join(dir, p), "utf8")).window.document;
/** What a reader is told: the text and the labels read aloud. */
const told = (doc) => [doc.body.textContent, ...[...doc.querySelectorAll("[aria-label]")].map((e) => e.getAttribute("aria-label"))].join(" \n ");
/** The past reports' own average is no range to a date ahead, and it can be the same figure. */
const PAST_IMPLIED = /Average implied\s*±[\d.]+%/g;
const all = (doc, selector) => [...doc.querySelectorAll(selector)].map((e) => e.textContent.replace(/\s+/g, " ").trim());

/** The day 2 weeks leaves, the day every price has left, and the day the last options range has. */
const DAYS = [EXAMPLE_DAYS[1], EXAMPLE_DAYS[2], leavesOn(READ.options.cone.at(-1).ends)];
const words = (iso) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const built = {};
beforeAll(async () => {
  for (const day of DAYS) built[day] = await build(day);
}, 300000);

describe.each(DAYS)("the build of %s", (day) => {
  const example = exampleOn(day);

  it("passes the gates that read a built folder", async () => {
    for (const gate of ["ci/check-content.mjs", "ci/check-entry-box.mjs"]) {
      const r = await run([join(root, gate), "--dist", built[day]]);
      expect.soft(r.status, `${gate}\n${r.stdout}${r.stderr}`).toBe(0);
    }
  }, 60000);

  it("names that day's link picture, which is there, and leaves the first one where shared links find it", () => {
    for (const p of ["index.html", "pricing/index.html"]) {
      expect.soft(page(built[day], p).querySelector('meta[property="og:image"]').content, p).toBe(`https://twiceover.io/${example.shareFile}`);
    }
    expect.soft(existsSync(join(built[day], example.shareFile))).toBe(true);
    expect.soft(existsSync(join(built[day], exampleOn(READ_DAY).shareFile))).toBe(true);
  });

  it("shows no price, range or TODAY for a date that has arrived, on the home page or /app", () => {
    const left = exampleOn(READ_DAY).horizons.filter((h) => !example.horizons.some((e) => e.horizon === h.horizon));
    for (const p of ["index.html", "app/index.html"]) {
      const said = told(page(built[day], p)).replaceAll(example.caption, "").replace(PAST_IMPLIED, "");
      expect.soft(told(page(built[day], p)), `${p}: the caption stands`).toContain(example.caption);
      const first = READ.outlook.horizons[0].ends;
      for (const h of left) expect.soft(said, `${p}: $${h.price}`).not.toMatch(new RegExp(`\\$${h.price}(?![\\d.,])`));
      for (const t of [`±${READ.options.cone[0].pct.toFixed(1)}%`, "TODAY", "· · ·", words(first), words(first).toUpperCase()]) expect.soft(said, `${p}: ${t}`).not.toContain(t);
    }
  });

  it("draws the price for 3 months while its date is ahead, then the starting price alone, in every picture", () => {
    const mid = example.horizons.find((h) => h.horizon === "mid");
    for (const [p, least] of [["index.html", 4], ["app/index.html", 1], ["potato/index.html", 1], ["how-our-analysis-works/index.html", 3]]) {
      const pictures = [...page(built[day], p).querySelectorAll("svg.op")];
      expect.soft(pictures.length, p).toBeGreaterThanOrEqual(least);
      for (const svg of pictures) {
        const where = `${p} ${svg.getAttribute("class")}`;
        expect.soft(svg.querySelectorAll(".op-pt").length, where).toBe(example.horizons.length);
        expect.soft(svg.textContent, where).toContain(money(SPOT));
        if (mid) expect.soft(svg.querySelector(".op-line")?.textContent, where).toContain(`$${mid.price} by ${words(mid.ends)}`);
        else expect.soft(svg.querySelector(".op-line"), where).toBeNull();
      }
    }
    const home = page(built[day], "index.html");
    const notes = all(home, ".opic .proof__band-note");
    expect.soft(notes.length).toBeGreaterThan(0);
    expect.soft(new Set(notes)).toEqual(new Set([`Example, ${READ_DAY_WORDS}`]));
    expect.soft(new Set(all(home, ".opic .proof__band-ttl"))).toEqual(new Set([ANALYSIS_TITLE]));
    expect.soft(all(home, "figcaption").at(-1)).toBe("Any US-listed stock's analysis, opening with its projected prices");
    expect.soft(all(page(built[day], "app/index.html"), ".app-block__example")).toEqual([expect.stringContaining(example.caption.replace("\u00a0", " "))]);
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
});
