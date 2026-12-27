/**
 * The rehearsal's own judgment (ADR 1201 Amendment 3, point 7), without a browser: the read is a stand-in that gives
 * back what the live app printed. What it must do is go red.
 */
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { screenOf, streamOf } from "../../test-fixtures/analysis/exmp.mjs";
import { CASES, STREAMS, rehearse } from "./rehearse.mjs";

let out;
beforeEach(() => (out = mkdtempSync(join(tmpdir(), "rehearse-"))));
afterEach(() => rmSync(out, { recursive: true, force: true }));

const MADE_WITH = JSON.parse(readFileSync(join(STREAMS, "made-with.json"), "utf8")).app;
/** The live app as it was: it draws for a stream what it drew for it then. `change` is what the app has become since. */
const app = (change = (got) => got) => async ({ stub }) => {
  const { body } = stub("POST", "/api/public/admission");
  const name = [...Object.keys(CASES), "cards"].find((n) => streamOf(n) === body);
  return change({ ...screenOf(name), build: MADE_WITH, body, pageError: null }, name);
};
const run = (read, more = {}) => {
  const lines = [];
  return rehearse({ live: "https://app.twiceover.io", out, read, log: (l) => lines.push(l), ...more }).then((done) => ({ done, said: lines.join("\n") }));
};

describe("the rehearsal", () => {
  it("plays a call, the app's kept copy, both splits and no price, and says so", async () => {
    const { done, said } = await run(app());
    expect.soft(Object.keys(done)).toEqual(["call", "call-again", "split", "split-2-weeks", "none"]);
    expect.soft(said).toContain("Green: call, call-again, split, split-2-weeks, none.");
    expect.soft(said).not.toContain("WARNING");
    // The log is public. It names no figure of the analysis.
    expect.soft(said).not.toMatch(/\$\d|Bullish/);
  });

  it("is red on the three cards the app's server sent until 26 December", async () => {
    await expect(run(app(), { cases: ["cards"] })).rejects.toThrow(/1 of 1 red/);
  });

  it("is red when the page no longer has what the capture reads, and names every case that broke", async () => {
    const renamed = app((got) => ({ ...got, outlook: null }));
    await expect(run(renamed)).rejects.toThrow(/5 of 5 red\. call: .*split: .*none: /);
  });

  it("is red when a record holds another thing than its stream", async () => {
    // Whatever the reason a price is dropped for, a page would say there is none.
    const unread = app((got, name) => (name === "call" ? { ...got, ...screenOf("none"), body: streamOf("none"), pageError: null } : got));
    await expect(run(unread)).rejects.toThrow(/1 of 5 red\. call: the record holds no price, and it should hold a price/);
  });

  it("says when the app is a later build than the one that made the streams", async () => {
    const { said } = await run(app((got) => ({ ...got, build: "f".repeat(40) })));
    expect.soft(said).toMatch(/WARNING: the app is at f{40} and the streams were made with [0-9a-f]{40}\./);
    const { said: unnamed } = await run(app((got) => ({ ...got, build: "<b>words</b>" })));
    expect.soft(unnamed).toContain("a build it does not name");
  });
});
