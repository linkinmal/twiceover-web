/**
 * Two test files build the site (ci/blog-build.test.mjs, ci/analysis-build.test.mjs) and Vitest runs them at once.
 * A build writes into the tree's own `.astro/` and the generated tokens, so two at once read each other's content.
 * This holds one build at a time, across worker processes.
 */
import { createHash } from "node:crypto";
import { mkdirSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/** Longer than any build here: a lock this old was left by a killed run. */
const STALE_MS = 150_000;

export function oneBuildAtATime(root, run) {
  const lock = join(tmpdir(), `astro-build-${createHash("sha256").update(root).digest("hex").slice(0, 12)}.lock`);
  const nap = new Int32Array(new SharedArrayBuffer(4));
  for (;;) {
    try {
      mkdirSync(lock);
      break;
    } catch (e) {
      if (e.code !== "EEXIST") throw e;
      const held = statSync(lock, { throwIfNoEntry: false });
      if (held && Date.now() - held.mtimeMs > STALE_MS) rmSync(lock, { recursive: true, force: true });
      else Atomics.wait(nap, 0, 0, 100);
    }
  }
  try {
    return run();
  } finally {
    rmSync(lock, { recursive: true, force: true });
  }
}
