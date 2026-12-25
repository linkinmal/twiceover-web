/**
 * Three test files build the site (ci/blog-build, ci/analysis-build, scripts/example-days) and Vitest runs them at once.
 * A build writes into the tree's own `.astro/` and the generated tokens, so two at once read each other's content.
 * This holds one build at a time, across worker processes.
 *
 * **Nothing here, and nothing a build file spawns, may hold the worker.** A Vitest worker that gets no turn of its
 * event loop for 60 seconds ends the run red ("Timeout calling onTaskUpdate") with every test passing, and this
 * suite gates every deploy. So the wait for the lock is a timer, and a child process is `runNode`, never `spawnSync`.
 */
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

/** Longer than any build here: a lock this old was left by a killed run. */
const STALE_MS = 150_000;

export async function oneBuildAtATime(root, run) {
  const lock = join(tmpdir(), `astro-build-${createHash("sha256").update(root).digest("hex").slice(0, 12)}.lock`);
  for (;;) {
    try {
      mkdirSync(lock);
      break;
    } catch (e) {
      if (e.code !== "EEXIST") throw e;
      const held = statSync(lock, { throwIfNoEntry: false });
      if (held && Date.now() - held.mtimeMs > STALE_MS) rmSync(lock, { recursive: true, force: true });
      else await sleep(100);
    }
  }
  try {
    return await run();
  } finally {
    rmSync(lock, { recursive: true, force: true });
  }
}

/** `spawnSync(node, args)` without holding the worker: the same `status`, `stdout` and `stderr`. */
export function runNode(args, options) {
  return new Promise((resolve) => {
    execFile(process.execPath, args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024, ...options }, (error, stdout, stderr) => {
      // A child ended by a signal (the timeout) has no exit code: its status is null, as with spawnSync.
      const status = !error ? 0 : typeof error.code === "number" ? error.code : null;
      resolve({ status, stdout, stderr: stderr || (error?.message ?? "") });
    });
  });
}
