/**
 * The Worker source gate's one opening (stock-analyst-platform#4594): the browser's name may be read by one exact
 * statement, once. Run here on made-up Worker folders, since the gate reads the folder beside it.
 */
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const READ = 'return PREVIEW_ROBOTS.test(request.headers.get("user-agent") ?? "");';

function gate(...files) {
  const dir = mkdtempSync(join(tmpdir(), "worker-gate-"));
  mkdirSync(join(dir, "ci"));
  mkdirSync(join(dir, "worker"));
  cpSync("ci/check-worker-source.mjs", join(dir, "ci/check-worker-source.mjs"));
  files.forEach((body, i) => writeFileSync(join(dir, `worker/f${i}.js`), body));
  const r = spawnSync(process.execPath, [join(dir, "ci/check-worker-source.mjs")], { encoding: "utf8" });
  rmSync(dir, { recursive: true, force: true });
  return r;
}

const robot = (line) => `const PREVIEW_ROBOTS = /Twitterbot/i;\nexport function isPreviewRobot(request) {\n  ${line}\n}\n`;

describe("the Worker source gate and the browser's name", () => {
  it("passes the one statement that answers whether this is a preview robot", () => {
    expect(gate(robot(READ)).status).toBe(0);
  });

  it.each([
    ["a kept value", 'const ua = request.headers.get("user-agent"); return PREVIEW_ROBOTS.test(ua);'],
    ["a second read beside it", `console.log(request.headers.get("user-agent")); ${READ}`],
    ["the statement twice", `${READ}\n  ${READ}`],
    ["another list", 'return OTHER.test(request.headers.get("user-agent") ?? "");'],
  ])("fails %s", (_name, line) => {
    const r = gate(robot(line));
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/denylist/);
  });

  it("fails the statement in a second file", () => {
    expect(gate(robot(READ), robot(READ)).status).toBe(1);
  });
});
