import { execFileSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CHROME_DEFAULT, evaluateIn, openBrowser } from "./browser.mjs";

const fake = fileURLToPath(new URL("../../test-fixtures/analysis/fake-browser.mjs", import.meta.url));
const chrome = [CHROME_DEFAULT, "/usr/bin/google-chrome"].find((p) => existsSync(p));

let tmp;
let said;
beforeEach(() => {
  tmp = mkdtempSync(join(tmpdir(), "browser-test-"));
  vi.stubEnv("TMPDIR", tmp);
  said = vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  rmSync(tmp, { recursive: true, force: true });
});

const profiles = () => readdirSync(tmp);
/** Every process started for this test's profiles: each names its profile in its arguments. */
const processes = () => execFileSync("ps", ["-A", "-ww", "-o", "args="], { encoding: "utf8" }).split("\n").filter((l) => l.includes(tmp));

describe("closing the browser", () => {
  it("ends the children too, and deletes the profile they were writing into", async () => {
    const { close } = await openBrowser({ chromePath: fake });
    expect(profiles()).toHaveLength(1);
    expect(processes().length).toBeGreaterThan(1);
    await close();
    expect(processes()).toEqual([]);
    expect(profiles()).toEqual([]);
    expect(said).not.toHaveBeenCalled();
  });

  it("never throws over an answer already in hand: it says what it left behind", { timeout: 30_000 }, async () => {
    const { close } = await openBrowser({ chromePath: fake, chromeArgs: ["--stuck"] });
    const [name] = profiles();
    const read = async () => {
      try {
        return "the answer";
      } finally {
        await close();
      }
    };
    try {
      await expect(read()).resolves.toBe("the answer");
      expect(processes()).toEqual([]);
      expect(said).toHaveBeenCalledTimes(1);
      expect(said.mock.calls[0][0]).toContain(`profile is still at ${join(tmp, name)}`);
    } finally {
      mkdirSync(join(tmp, name, "stuck"), { recursive: true });
      chmodSync(join(tmp, name, "stuck"), 0o755);
    }
  });

  // The real one, on Linux in a pull request's own checks. Not where the site is published: no post waits on a browser.
  it.skipIf(!chrome || ["push", "schedule", "workflow_dispatch"].includes(process.env.GITHUB_EVENT_NAME))("leaves nothing of the real Chrome, five times", { timeout: 120_000 }, async () => {
    for (let i = 0; i < 5; i++) {
      const { cdp, close } = await openBrowser({ chromePath: chrome });
      expect(await evaluateIn(cdp, "1 + 1")).toBe(2);
      expect(processes().length).toBeGreaterThan(1);
      await close();
      expect(processes()).toEqual([]);
      expect(profiles()).toEqual([]);
    }
    expect(said).not.toHaveBeenCalled();
  });
});
