/**
 * The home page's example must not show a passed date (stock-analyst-platform#4746). Every case fixes its
 * own "today": this suite gates deploys, and it must never turn red because of the calendar.
 */
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { exampleDate, liveExample, marketDay } from "./check-example-date.mjs";
import { spreadExpiry } from "../src/charts/example.mjs";
import { SPREAD } from "../src/charts/site-fixture.mjs";
import READ from "../src/data/home-read.json" with { type: "json" };

const script = fileURLToPath(new URL("./check-example-date.mjs", import.meta.url));
const repo = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

/** The committed read with its two other dates moved far out, so one date can be read at a time. */
const clear = () => ({ ...structuredClone(READ), earnings: { impliedMove: "±1.0%", throughExpiry: "Dec 17, 2027" } });
const on = (today, due = 3, read = READ) => exampleDate(read, today, due);

describe("exampleDate", () => {
  it("is red from three days before the earliest date shown, and says a projection leaves by itself", () => {
    expect.soft(on("2027-01-01").ok, "four days before Jan 5").toBe(true);
    for (const day of ["2027-01-02", "2027-01-03"]) {
      const due = on(day);
      expect.soft(due.ok, day).toBe(false);
      expect.soft(due.message, day).toContain("the $334 projection, 2027-01-05 (it leaves the page by itself with the morning build of 2027-01-04; nothing to edit)");
      expect.soft(due.message, day).toContain("the ±5.5% options range, 2027-01-05");
    }
    expect.soft(on("2027-01-04").ok, "the build has taken it off").toBe(true);
  });

  it("then reads the Earnings card's expiry, three days before it and after it", () => {
    expect.soft(on("2027-01-25").ok).toBe(true);
    const due = on("2027-01-26");
    expect.soft(due.ok).toBe(false);
    expect.soft(due.message).toMatch(/is due, 3 day\(s\) .*Earnings card, 2027-01-29 \(draw the Earnings card without the passed move/);
    const after = on("2027-01-30", 0);
    expect.soft(after.ok).toBe(false);
    expect.soft(after.message).toMatch(/has passed: the implied move on the Earnings card, 2027-01-29/);
  });

  it("reads the made-up position's expiry, the date the page draws it with", () => {
    expect.soft(spreadExpiry(READ)).toBe(SPREAD.expiryIso);
    expect.soft(SPREAD.expiryIso).toBe("2027-03-19");
    expect.soft(on("2027-03-15", 3, clear()).ok).toBe(true);
    const due = on("2027-03-16", 3, clear());
    expect.soft(due.ok).toBe(false);
    expect.soft(due.message).toContain("the made-up position's expiry, 2027-03-19 (move the expiry");
  });

  it("names what has passed and what is coming in one run, so an unfixed date hides no later one", () => {
    const both = on("2027-03-16");
    expect.soft(both.message).toMatch(/has passed: .*2027-01-29.* It also is due, 3 day\(s\) .*2027-03-19/);
  });

  it("is red before fewer than two projected prices are left, whatever else is in order", () => {
    // Without the position in the way: Mar 23 leaves on Mar 22, so from Mar 19 the warning is the count.
    const read = { ...clear(), readAsOf: "2027-03-18T12:00:00Z" };
    expect.soft(on("2027-03-18", 3, read).ok).toBe(true);
    const due = on("2027-03-19", 3, read);
    expect.soft(due.ok).toBe(false);
    expect.soft(due.message).toContain("has 1 projected price(s) left");
    expect.soft(on("2027-03-22", 0, read).ok, "a push is held only by a date that has passed").toBe(true);
  });

  it("fails on a file that states no dates, so it cannot pass by being empty", () => {
    const noCone = { ...READ, options: { cone: [] } };
    const words = { ...READ, earnings: { throughExpiry: "next month" } };
    for (const bad of [{}, noCone, words, { ...READ, outlook: { horizons: [] } }, { ...READ, readAsOf: undefined }]) {
      expect.soft(on("2026-12-22", 3, bad).ok, JSON.stringify(Object.keys(bad))).toBe(false);
    }
    expect.soft(on("soon").ok).toBe(false);
  });

  it("reads the committed example", () => {
    expect(exampleDate(READ, READ.readAsOf.slice(0, 10)).ok).toBe(true);
  });

  it("takes today from the market's clock", () => {
    expect(marketDay(new Date("2027-01-06T03:00:00Z"))).toBe("2027-01-05");
  });
});

describe("liveExample", () => {
  const page = (file) => `<head><meta property="og:image" content="https://twiceover.io/${file}"></head>`;

  it("passes when the live page names the picture today's build names, and says what to do when it does not", () => {
    expect.soft(liveExample(page("b.png"), "b.png").ok).toBe(true);
    const stale = liveExample(page("a.png"), "b.png");
    expect.soft(stale.ok).toBe(false);
    expect.soft(stale.message).toMatch(/not today's: .*a\.png.*b\.png.*Run the ci workflow/);
    expect.soft(liveExample("<head></head>", "b.png").ok).toBe(false);
  });
});

describe("the command", () => {
  it("exits 1 with an error annotation inside the window, and 0 before it", () => {
    const dir = mkdtempSync(join(tmpdir(), "example-date-"));
    try {
      const file = join(dir, "read.json");
      writeFileSync(file, JSON.stringify(READ));
      const run = (...args) => spawnSync(process.execPath, [script, "--file", file, ...args], { encoding: "utf8" });

      const passed = run("--today", "2027-02-01");
      expect.soft(passed.status).toBe(1);
      expect.soft(passed.stdout).toMatch(/^::error::.*has passed/);
      expect.soft(run("--today", "2027-01-02").status).toBe(0);
      expect.soft(run("--today", "2027-01-02", "--due-days", "3").status).toBe(1);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("where it runs", () => {
  const workflow = repo(".github/workflows/example-date.yml").replace(/^\s*#.*$/gm, "");

  it("runs daily and on main, and on a pull request only when the home page or the example changes", () => {
    expect.soft(workflow).toMatch(/\n  schedule:\n    - cron: /);
    expect.soft(workflow).toMatch(/\n  push:\n    branches: \[main\]/);
    expect.soft(workflow).toMatch(/\n  pull_request:\n    paths:\n      - src\/pages\/index\.astro\n      - src\/data\/home-read\.json\n      - src\/charts\/example\.mjs\n      - src\/charts\/site-fixture\.mjs\n  workflow_dispatch:/);
    expect.soft(workflow).toContain("node ci/check-example-date.mjs");
    expect.soft(workflow).not.toMatch(/\bsecrets\b|npm (ci|install)/);
  });

  it("reads the live page only after a deploy can have happened, and after both morning builds", () => {
    expect.soft(workflow).toMatch(/--live\n        if: \$\{\{ !cancelled\(\) && \(github\.event_name == 'schedule' \|\| github\.event_name == 'workflow_dispatch'\) \}\}/);
    const hour = (yml) => [...yml.matchAll(/cron: "\d+ (\d+) /g)].map((m) => Number(m[1]));
    expect.soft(Math.min(...hour(workflow))).toBeGreaterThan(Math.max(...hour(repo(".github/workflows/ci.yml"))));
  });

  it("is no part of the workflow that publishes, so a stale example holds back no post", () => {
    expect.soft(repo(".github/workflows/ci.yml")).not.toContain("example-date");
    expect.soft(repo("package.json")).not.toContain("check:example");
  });
});
