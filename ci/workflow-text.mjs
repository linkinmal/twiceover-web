/** A workflow file read as text, for the tests that pin what its jobs may do. Comments are left in. */

/** The workflow's jobs, by name, each as its raw text. */
export function jobsOf(yml) {
  const body = yml.slice(yml.indexOf("\njobs:\n") + "\njobs:\n".length);
  const parts = body.split(/^  ([\w-]+):\n/m);
  const jobs = {};
  for (let i = 1; i < parts.length; i += 2) jobs[parts[i]] = parts[i + 1];
  return jobs;
}

/** A job's steps, each as its raw text. */
export const stepsOf = (job = "") => job.split(/\n      - /).slice(1);

/** Every command a job's `run:` steps execute, one line each. */
export function commandsOf(job) {
  const out = [];
  for (const s of stepsOf(job)) {
    const m = /(?:^|\n\s*)run: ?(\|)?([^\n]*)((?:\n {10,}[^\n]*)*)/.exec(s);
    if (!m) continue;
    if (m[1]) out.push(...m[3].split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("#")));
    else out.push(m[2].trim());
  }
  return out;
}
