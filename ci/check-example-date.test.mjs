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

import { exampleDate, marketDay } from "./check-example-date.mjs";
import READ from "../src/data/home-read.json" with { type: "json" };

const read = (ends) => ({ ticker: "AAPL", outlook: { horizons: [{ horizon: "near", ends }] } });
const script = fileURLToPath(new URL("./check-example-date.mjs", import.meta.url));
const repo = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

describe("exampleDate", () => {
  it("passes up to and on the near date, and fails the day after with what to do", () => {
    expect.soft(exampleDate(read("2027-01-05"), "2026-12-22").ok).toBe(true);
    expect.soft(exampleDate(read("2027-01-05"), "2027-01-05").ok, "the date itself has not passed").toBe(true);

    const after = exampleDate(read("2027-01-05"), "2027-01-06");
    expect.soft(after.ok).toBe(false);
    expect.soft(after.message).toContain("Refresh src/data/home-read.json (lab line 28");
    expect.soft(after.message).toContain("ended 2027-01-05");
    expect.soft(after.message).toContain("npm run gen:og-cards");
  });

  it("warns inside the due window when asked for one, and not a day earlier", () => {
    expect.soft(exampleDate(read("2027-01-05"), "2027-01-01", 3).ok).toBe(true);
    const due = exampleDate(read("2027-01-05"), "2027-01-02", 3);
    expect.soft(due.ok).toBe(false);
    expect.soft(due.message).toMatch(/is due: .* 3 day\(s\)/);
    expect.soft(due.message).toContain("lab line 28");
  });

  it("fails on a file that states no near date, so it cannot pass by being empty", () => {
    for (const bad of [{}, read(undefined), read("Jan 5"), { outlook: { horizons: [] } }]) {
      expect.soft(exampleDate(bad, "2026-12-22").ok, JSON.stringify(bad)).toBe(false);
    }
  });

  it("reads the committed example", () => {
    expect(exampleDate(READ, READ.readAsOf.slice(0, 10)).ok).toBe(true);
  });

  it("takes today from the market's clock", () => {
    expect(marketDay(new Date("2027-01-06T03:00:00Z"))).toBe("2027-01-05");
  });
});

describe("the command", () => {
  it("exits 1 with an error annotation once the date has passed, and 0 before it", () => {
    const dir = mkdtempSync(join(tmpdir(), "example-date-"));
    try {
      const file = join(dir, "read.json");
      writeFileSync(file, JSON.stringify(read("2027-01-05")));
      const run = (...args) => spawnSync(process.execPath, [script, "--file", file, ...args], { encoding: "utf8" });

      const passed = run("--today", "2027-01-06");
      expect.soft(passed.status).toBe(1);
      expect.soft(passed.stdout).toMatch(/^::error::.*lab line 28/);
      expect.soft(run("--today", "2027-01-04").status).toBe(0);
      expect.soft(run("--today", "2027-01-04", "--due-days", "3").status).toBe(1);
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
    expect.soft(workflow).toMatch(/\n  pull_request:\n    paths:\n      - src\/pages\/index\.astro\n      - src\/data\/home-read\.json\n  workflow_dispatch:/);
    expect.soft(workflow).toContain("node ci/check-example-date.mjs");
    expect.soft(workflow).not.toMatch(/\bsecrets\b|npm (ci|install)/);
  });

  it("is no part of the workflow that publishes, so a stale example holds back no post", () => {
    expect.soft(repo(".github/workflows/ci.yml")).not.toContain("example-date");
    expect.soft(repo("package.json")).not.toContain("check:example");
  });
});
