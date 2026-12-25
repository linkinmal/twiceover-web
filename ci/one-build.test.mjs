/**
 * The build files must never hold their Vitest worker (one-build.mjs): 60 s without a turn of its event loop ends the
 * run red with every test passing, and only a slow machine shows it. These fail on a fast one.
 */
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { describe, expect, it } from "vitest";

import { oneBuildAtATime, runNode } from "./one-build.mjs";

const root = new URL("..", import.meta.url).pathname;

describe("one build at a time", () => {
  it("holds a second build until the first has finished, and waits for it without holding the worker", async () => {
    const tree = mkdtempSync(join(tmpdir(), "one-build-"));
    const order = [];
    let finish;
    const first = oneBuildAtATime(tree, async () => {
      order.push("first in");
      await new Promise((resolve) => (finish = resolve));
      order.push("first out");
    });
    const second = oneBuildAtATime(tree, () => order.push("second in"));
    await sleep(250); // resolves only if the second's wait leaves the event loop free
    expect(order).toEqual(["first in"]);
    finish();
    await Promise.all([first, second]);
    expect(order).toEqual(["first in", "first out", "second in"]);
    rmSync(tree, { recursive: true });
  });

  it("runs a child while timers still fire, and reports its status and output as spawnSync does", async () => {
    let ticks = 0;
    const timer = setInterval(() => (ticks += 1), 20);
    const r = await runNode(["-e", "setTimeout(() => { console.log('out'); console.error('err'); process.exit(3); }, 300)"]);
    clearInterval(timer);
    expect.soft(ticks).toBeGreaterThan(2);
    expect.soft(r).toEqual({ status: 3, stdout: "out\n", stderr: "err\n" });
    const late = await runNode(["-e", "setTimeout(() => {}, 30000)"], { timeout: 200 });
    expect.soft(late.status, "ended by the timeout").toBeNull();
    expect.soft(late.stderr).toContain("Command failed");
  });

  it("is how every file that takes the lock runs its steps: none spawns or waits synchronously", () => {
    const users = ["ci", "scripts", "src"]
      .flatMap((dir) => readdirSync(join(root, dir), { recursive: true }).map((f) => join(dir, f)))
      .filter((f) => f.endsWith(".test.mjs") && f !== join("ci", "one-build.test.mjs"))
      .map((f) => [f, readFileSync(join(root, f), "utf8")])
      .filter(([, source]) => /from "[^"]*one-build\.mjs"/.test(source));
    expect(users.length, "something to read").toBeGreaterThanOrEqual(3);
    for (const [file, source] of users) expect.soft(source, file).not.toMatch(/\b(spawnSync|execSync|execFileSync)\b|Atomics\.wait/);
  });
});
