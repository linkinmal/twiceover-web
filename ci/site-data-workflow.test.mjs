/**
 * What site-data.yml may do, and what no other workflow may (Security's W1 and K1 on stock-analyst-platform#4766, ADR
 * 1211 Decision 1). One job can write to this repository and one step holds the price key; both hold for minutes and
 * neither runs anything that was installed.
 */
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { commandsOf, jobsOf, stepsOf } from "./workflow-text.mjs";

const folder = join(process.cwd(), ".github/workflows");
/** Every workflow without its comments, so that a word in one neither passes a test nor fails it. */
const ALL = Object.fromEntries(readdirSync(folder).map((f) => [f, readFileSync(join(folder, f), "utf8").replace(/^\s*#.*\n/gm, "").replace(/ #.*$/gm, "")]));
const yml = ALL["site-data.yml"];
const jobs = jobsOf(yml);
const holding = (re) => Object.keys(ALL).filter((f) => re.test(ALL[f]));
const nameOf = (step) => /^(?:name|uses): (.*)/.exec(step)[1];
const crons = (text) => [...text.matchAll(/^ {4}- cron: "([^"]+)"$/gm)].map((m) => m[1]);
/** The minute of the day a cron line names. */
const minutes = (cron) => Number(cron.split(" ")[1]) * 60 + Number(cron.split(" ")[0]);
const TOP = (text) => /\non:\n((?: {2}.*\n|\n)+)/.exec(text)[1].match(/^ {2}[\w]+/gm).map((l) => l.trim());

describe("across every workflow", () => {
  it("none can be started through the API's repository_dispatch, which a token that writes contents may send", () => {
    expect.soft(Object.keys(ALL).length).toBeGreaterThan(5);
    expect(holding(/repository_dispatch/)).toEqual([]);
  });

  it("a secret is in ci.yml and site-data.yml alone", () => {
    expect(holding(/\bsecrets\b/)).toEqual(["ci.yml", "site-data.yml"]);
  });

  it("the price key and its environment are named in site-data.yml alone", () => {
    expect.soft(holding(/TIINGO/i)).toEqual(["site-data.yml"]);
    expect.soft(holding(/market-data/)).toEqual(["site-data.yml"]);
  });

  it("one job can write, to contents and nothing else", () => {
    const writes = Object.entries(ALL).flatMap(([f, text]) => (text.match(/^.*\bwrite(?:-all)?\b.*$/gm) ?? []).filter((l) => /:/.test(l) && !/run:/.test(l)).map((l) => `${f}: ${l.trim()}`));
    expect.soft(writes).toEqual(["site-data.yml: contents: write"]);
    expect.soft(jobs.publish).toMatch(/\n    permissions:\n      contents: write\n    steps:/);
    expect.soft(yml).toMatch(/\npermissions:\n  contents: read\n/);
    expect.soft(yml.match(/permissions:/g)).toHaveLength(2);
    for (const [f, text] of Object.entries(ALL)) expect.soft(text, `${f} states its grant`).toMatch(/\npermissions:\n/);
  });
});

describe("site-data.yml", () => {
  it("starts on its schedule, before the daily build, or by hand with one yes or no to answer, and in no other way", () => {
    expect.soft(TOP(yml)).toEqual(["schedule", "workflow_dispatch"]);
    expect.soft(crons(yml)).toEqual(["17 10 * * 2-6"]);
    expect.soft(minutes(crons(ALL["ci.yml"])[0])).toBeGreaterThan(minutes(crons(yml)[0]));
    expect.soft(yml).toMatch(/\n    inputs:\n      recheck:\n        description: [^\n]+\n        type: boolean\n        default: false\n\npermissions:/);
    expect.soft(yml).toMatch(/\nconcurrency:\n  group: site-data\n  cancel-in-progress: false\n/);
  });

  it("runs each job on main alone", () => {
    expect.soft(Object.keys(jobs)).toEqual(["find", "moves", "publish"]);
    for (const [name, job] of Object.entries(jobs)) {
      const when = /^ {4}if: \$\{\{ (.*) \}\}$/m.exec(job)?.[1] ?? "";
      expect.soft(when.split(" && "), name).toContain("github.ref == 'refs/heads/main'");
      expect.soft(when, `${name}: nothing else can let it start`).not.toContain("||");
    }
  });

  it("gives the price key to one step of one job, and the writing token to one step of another", () => {
    const steps = Object.entries(jobs).flatMap(([job, text]) => stepsOf(text).map((s) => [`${job}: ${nameOf(s)}`, s]));
    expect.soft(steps.filter(([, s]) => /secrets/.test(s)).map(([at]) => at)).toEqual(["moves: Ask"]);
    expect.soft(steps.filter(([, s]) => /github\.token|GITHUB_TOKEN/.test(s)).map(([at]) => at)).toEqual(["publish: Push"]);
    expect.soft(yml.match(/secrets\S*/g)).toEqual(["secrets.TIINGO_API_TOKEN"]);
    expect.soft(yml.match(/github\.token|GITHUB_TOKEN/g)).toEqual(["github.token"]);
    expect.soft(Object.fromEntries(Object.entries(jobs).map(([j, text]) => [j, /\n {4}environment: (.*)/.exec(text)?.[1]]))).toEqual({ find: undefined, moves: "market-data", publish: undefined });
  });

  it("keeps no credentials on disk, installs nothing, and pins each action to a commit", () => {
    const uses = yml.match(/uses: .*/g);
    for (const u of uses) expect.soft(u.trim()).toMatch(/^uses: actions\/(checkout|upload-artifact|download-artifact)@[0-9a-f]{40}$/);
    for (const [name, job] of Object.entries(jobs)) {
      const checkouts = stepsOf(job).filter((s) => s.startsWith("uses: actions/checkout@"));
      expect.soft(checkouts, name).toHaveLength(1);
      expect.soft(checkouts[0].trimEnd(), `${name}: main's own code, and no key left beside it`).toMatch(/^uses: \S+\n {8}with:\n {10}persist-credentials: false$/);
    }
    expect.soft(yml).not.toMatch(/\bnpm\b|\bnpx\b|pnpm|\bcache\b|continue-on-error/);
  });

  it("puts each download in a folder of its own, never over the code it runs", () => {
    const downloads = Object.values(jobs).flatMap(stepsOf).filter((s) => s.startsWith("uses: actions/download-artifact@"));
    expect(downloads.map((s) => /\n {10}name: (\S+)\n {10}path: (\S+)/.exec(s)?.slice(1))).toEqual([["found", "found"], ["found", "found"], ["answers", "answers"]]);
  });

  it("puts no input or output of a job inside a command", () => {
    for (const s of Object.values(jobs).flatMap(stepsOf)) if (/\brun: /.test(s)) expect.soft(s.slice(s.indexOf("run: "))).not.toContain("${{");
    expect.soft(yml.match(/inputs\.\w+/g).every((i) => i === "inputs.recheck")).toBe(true);
  });

  it("on a recheck, keeps no answers and never starts publish", () => {
    expect.soft(jobs.publish).toMatch(/^ {4}if: \$\{\{ !cancelled\(\) && .* && !inputs\.recheck \}\}$/m);
    expect.soft(stepsOf(jobs.moves).find((s) => /name: answers/.test(s))).toMatch(/\n {8}if: \$\{\{ !inputs\.recheck \}\}\n/);
    for (const [job, step] of [["find", "Find"], ["moves", "Ask"]]) expect.soft(stepsOf(jobs[job]).find((s) => nameOf(s) === step), step).toContain("RECHECK: ${{ inputs.recheck || false }}");
  });

  it("has the judge pass the files between the change and the push, and says what is left for a person last", () => {
    const names = stepsOf(jobs.publish).map(nameOf);
    expect.soft(names.slice(-5)).toEqual(["Data", "Add", "Judge", "Push", "Left for a person"]);
    const step = (name) => stepsOf(jobs.publish)[names.indexOf(name)];
    expect.soft(step("Judge").trim()).toBe("name: Judge\n        run: node ci/check-site-data.mjs");
    expect.soft(step("Push"), "on top of the commit it changed").toContain("DATA_COMMIT: ${{ steps.data.outputs.commit }}");
    expect.soft(step("Push")).not.toMatch(/\n {8}if:/);
    expect.soft(step("Left for a person"), "a refused or failed push does not hide the names").toContain("\n        if: ${{ !cancelled() }}\n");
  });
});

it("late-report.yml looks every day, after both daily builds, and holds no secret", () => {
  const late = ALL["late-report.yml"];
  expect.soft(TOP(late)).toEqual(["pull_request", "schedule", "workflow_dispatch"]);
  expect.soft(crons(late)).toEqual(["47 12 * * *"]);
  expect.soft(minutes(crons(late)[0])).toBeGreaterThan(minutes(crons(ALL["ci.yml"]).at(-1)));
  expect.soft(late).not.toMatch(/secrets|environment:/);
});

describe("its two short scripts, run", () => {
  const tmp = mkdtempSync(join(tmpdir(), "site-data-steps-"));
  afterAll(() => rmSync(tmp, { recursive: true, force: true }));
  const run = (step) => {
    const script = commandsOf(jobs.publish.split("\n      - ").filter((s) => s.startsWith(`name: ${step}\n`)).map((s) => `\n      - ${s}`).join("")).join("\n");
    const r = spawnSync("/bin/bash", ["-e", "-c", script], { cwd: tmp, encoding: "utf8" });
    return [r.status, r.stdout, r.stderr];
  };

  it("the last step is red with the names when there are any, and quiet when there is no list or an empty one", () => {
    expect.soft(run("Left for a person")).toEqual([0, "", ""]);
    writeFileSync(join(tmp, "look.txt"), "");
    expect.soft(run("Left for a person")).toEqual([0, "", ""]);
    writeFileSync(join(tmp, "look.txt"), "GS: look here\n");
    expect.soft(run("Left for a person")).toEqual([1, "GS: look here\n", ""]);
  });

  it("with no answers from the price job, Add is given an empty list", () => {
    run("Add"); // Its second line has no such script here, and fails.
    expect(readFileSync(join(tmp, "answers/answers.json"), "utf8")).toBe("[]\n");
  });
});
