/**
 * The site's data from a repository of its own (stock-analyst-platform#4766, ADR 1211 Decision 1), against a real local
 * one: the real one does not exist yet. The scripts run in a folder that holds only them, since they write the tree.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { judge } from "../ci/check-site-data.mjs";
import { formatAnswer, formatReports } from "../src/report-count/add-reports.mjs";
import { wholeData } from "../test-fixtures/report-count/whole.mjs";
import { main as add } from "./report-moves/add.mjs";

const root = process.cwd();
const tmp = mkdtempSync(join(tmpdir(), "site-data-"));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));
const git = (cwd, ...a) => execFileSync("git", a, { cwd, encoding: "utf8", env: { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@t", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@t" } }).trim();

const DATA = wholeData();
const REPORTS = formatReports(DATA.reports);
const ANSWER = formatAnswer(DATA.answer);
const NOW = new Date("2027-01-15T10:17:00Z");
const GOOD = { "report-moves/reports.json": REPORTS, "report-moves/answer.json": ANSWER };

let n = 0;
let bare;
let work;
let site;
let output;

/** Commits these files, and only these, to the data repository's main. */
function push(files, before = () => {}) {
  for (const name of readdirSync(work)) if (name !== ".git") rmSync(join(work, name), { recursive: true, force: true });
  for (const [path, body] of Object.entries(files)) {
    mkdirSync(dirname(join(work, path)), { recursive: true });
    writeFileSync(join(work, path), body);
  }
  before();
  git(work, "add", "-A");
  git(work, "commit", "-q", "--allow-empty", "-m", "data");
  git(work, "push", "-q", "origin", "HEAD:main");
  return git(work, "rev-parse", "HEAD");
}
const run = (script, { args = [], env = {} } = {}) => {
  rmSync(output, { force: true });
  const r = spawnSync("/bin/bash", [join(site, "scripts", script), ...args], { env: { PATH: process.env.PATH, HOME: process.env.HOME, TMPDIR: tmp, GITHUB_OUTPUT: output, ...env }, encoding: "utf8" });
  return { ...r, output: existsSync(output) ? readFileSync(output, "utf8") : "" };
};
const setRemote = (to) => writeFileSync(join(site, "scripts/site-data-remote.sh"), `SITE_DATA_REMOTE="${to}"\n`);
const fetchData = (opts) => run("fetch-site-data.sh", opts);
const at = (path) => join(site, "src/data", path);

beforeEach(() => {
  const dir = join(tmp, String(n++));
  [bare, work, site, output] = ["bare.git", "work", "site", "output"].map((x) => join(dir, x));
  mkdirSync(dir);
  git(dir, "init", "-q", "--bare", "-b", "main", bare);
  git(dir, "clone", "-q", bare, work);
  mkdirSync(join(site, "scripts"), { recursive: true });
  for (const f of ["fetch-site-data.sh", "assert-head-of-site-data.sh", "site-data-remote.sh"]) copyFileSync(join(root, "scripts", f), join(site, "scripts", f));
  mkdirSync(at("report-moves"), { recursive: true });
  mkdirSync(at("analysis"));
  writeFileSync(at("report-moves/reports.json"), "committed");
  writeFileSync(at("analysis/JPM.json"), "committed");
});

describe("before the data has a repository", () => {
  it("the build reads what is committed here, changes nothing and says so", () => {
    const r = fetchData();
    expect.soft(r.status, r.stderr).toBe(0);
    expect.soft(r.output).toBe("commit=committed\n");
    expect.soft(readFileSync(at("report-moves/reports.json"), "utf8")).toBe("committed");
    expect.soft(run("assert-head-of-site-data.sh", { env: { VERIFIED_DATA: "committed" } }).status).toBe(0);
  });
});

describe("the fetch", () => {
  it("puts one commit's files in place, whole, and names the commit", () => {
    const commit = push(GOOD);
    setRemote(bare);
    const r = fetchData();
    expect.soft(r.status, r.stderr).toBe(0);
    expect.soft(r.output).toBe(`commit=${commit}\n`);
    expect.soft(r.stdout).toContain(commit);
    expect.soft(readFileSync(at("report-moves/reports.json"), "utf8")).toBe(REPORTS);
    expect.soft(readFileSync(at("report-moves/answer.json"), "utf8")).toBe(ANSWER);
    // A record that is no longer in the data is no longer in the build.
    expect.soft(existsSync(at("analysis/JPM.json"))).toBe(false);
    expect.soft(judge(join(site, "src/data"), NOW).failures).toEqual([]);
  });

  it("carries a change of spacing alone through to a judged tree: the rehearsal of the first real run", () => {
    const first = push(GOOD);
    const spaced = push({ ...GOOD, "report-moves/answer.json": JSON.stringify(JSON.parse(ANSWER)) });
    expect.soft(spaced).not.toBe(first);
    expect.soft(fetchData({ args: [bare] }).output).toBe(`commit=${spaced}\n`);
    expect.soft(JSON.parse(readFileSync(at("report-moves/answer.json"), "utf8"))).toEqual(JSON.parse(ANSWER));
    expect.soft(judge(join(site, "src/data"), NOW).failures).toEqual([]);
  });

  it("does not fall back to the committed files when the repository cannot be read", () => {
    setRemote(join(tmp, "nowhere.git"));
    const r = fetchData();
    expect.soft(r.status).toBe(1);
    expect.soft(r.stderr).toContain("Could not read the main of the data repository");
    expect.soft(r.output).toBe("");
  });

  it("in verify, refuses a site built from other data than it judges", () => {
    const old = push(GOOD);
    const commit = push({ ...GOOD, "report-moves/answer.json": `${ANSWER} ` });
    expect.soft(fetchData({ args: [bare], env: { BUILT_DATA: commit } }).status).toBe(0);
    for (const said of [old, "committed", "unknown"]) {
      const r = fetchData({ args: [bare], env: { BUILT_DATA: said } });
      expect.soft(r.status, said).toBe(1);
      expect.soft(r.stderr).toContain("Re-run all jobs");
    }
    expect.soft(fetchData({ env: { BUILT_DATA: commit } }).status, "and the other way round").toBe(1);
  });

  it.each([
    ["a workflow", { ".github/workflows/x.yml": "on: push" }],
    ["a README", { "README.md": "free data" }],
    ["a stock's record under another name", { "analysis/jpm.json": "{}" }],
    ["a script beside a record", { "analysis/JPM.mjs": "x" }],
    ["a folder in a folder", { "analysis/x/JPM.json": "{}" }],
    ["a file with a line break in its name", { "analysis/JPM.json\nx": "{}" }],
    ["a file past the size limit", { "analysis/JPM.json": " ".repeat(262145) }],
  ])("refuses a commit that holds %s, and leaves the tree as it was", (_name, more) => {
    push({ ...GOOD, ...more });
    const r = fetchData({ args: [bare] });
    expect.soft(r.status).toBe(1);
    expect.soft(r.stderr).toContain("Refusing");
    expect.soft(readFileSync(at("report-moves/reports.json"), "utf8")).toBe("committed");
  });

  it("refuses a link and an executable in the place of a file", () => {
    push(GOOD, () => {
      rmSync(join(work, "report-moves/answer.json"));
      symlinkSync("/etc/hosts", join(work, "report-moves/answer.json"));
    });
    expect.soft(fetchData({ args: [bare] }).stderr).toContain("not a plain file");
    push(GOOD, () => execFileSync("chmod", ["+x", join(work, "report-moves/answer.json")]));
    expect.soft(fetchData({ args: [bare] }).stderr).toContain("not a plain file");
  });

  it("refuses a commit with a report file missing, and an empty one", () => {
    push({ "report-moves/reports.json": REPORTS });
    expect.soft(fetchData({ args: [bare] }).stderr).toContain("has no report-moves/answer.json");
    push({});
    expect.soft(fetchData({ args: [bare] }).stderr).toContain("is empty");
  });
});

describe("the deploy's last look", () => {
  it("passes on the head, and refuses a commit the data has moved past: an old deploy run again after a figure was withdrawn", () => {
    const withdrawn = push({ ...GOOD, "report-moves/answer.json": `${ANSWER} ` });
    setRemote(bare);
    expect.soft(run("assert-head-of-site-data.sh", { env: { VERIFIED_DATA: withdrawn } }).status).toBe(0);
    git(work, "revert", "--no-edit", "HEAD");
    git(work, "push", "-q", "origin", "HEAD:main");
    const r = run("assert-head-of-site-data.sh", { env: { VERIFIED_DATA: withdrawn } });
    expect.soft(r.status).toBe(1);
    expect.soft(r.stderr).toContain("it is now at");
  });

  it("refuses with no commit, with one from before the switch, and when the repository cannot be read", () => {
    push(GOOD);
    setRemote(bare);
    expect.soft(run("assert-head-of-site-data.sh").status).toBe(1);
    expect.soft(run("assert-head-of-site-data.sh", { env: { VERIFIED_DATA: "committed" } }).status).toBe(1);
    setRemote(join(tmp, "nowhere.git"));
    expect.soft(run("assert-head-of-site-data.sh", { env: { VERIFIED_DATA: "committed" } }).status).not.toBe(0);
  });
});

describe("a report through the whole path, with a made-up move", () => {
  it("goes in, the oldest goes out, and the site's judge passes it", () => {
    push(GOOD);
    fetchData({ args: [bare] });
    const next = { t: "WFC", date: "2027-01-14", timing: "before the open", when: "bmo", url: "https://www.sec.gov/Archives/edgar/data/72971/000007297127000009/wfc-20270114.htm" };
    const files = Object.fromEntries(["found", "answers", "message", "look"].map((f) => [f, join(tmp, `${f}-${n}`)]));
    writeFileSync(files.found, JSON.stringify({ rows: [next], look: [] }));
    writeFileSync(files.answers, JSON.stringify([{ ok: true, kind: "past-moves", source: "Tiingo", rows: [{ t: "WFC", date: "2027-01-14", when: "bmo", pct: 2.1 }], rehearsal: false }]));
    add(["--found", files.found, "--answers", files.answers, "--data", join(site, "src/data"), "--message", files.message, "--look", files.look], { log: () => {} });
    expect.soft(readFileSync(files.message, "utf8")).toBe("Report moves: WFC 2027-01-14\n");
    expect.soft(judge(join(site, "src/data"), NOW).failures).toEqual([]);
    const written = JSON.parse(readFileSync(at("report-moves/reports.json"), "utf8"));
    expect.soft(written.WFC.reports.map((r) => r.date)).toEqual(["2027-01-14", "2026-10-13", "2026-07-14", "2026-04-14"]);
    expect.soft(written.WFC.next).toEqual(DATA.reports.WFC.next);
    expect.soft(readFileSync(at("report-moves/reports.json"), "utf8")).toBe(formatReports(written));
    expect.soft(readFileSync(at("report-moves/answer.json"), "utf8")).not.toMatch(/tiingo/i);
  });
});
