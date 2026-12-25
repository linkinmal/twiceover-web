/**
 * The `site-data` branch, read and written (stock-analyst-platform#4766, ADR 1211 Decision 1), on a real local
 * repository. The scripts run in a folder that holds only them, since they write the tree.
 */
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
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
const TOKEN = "made-up-token-93817";

let n = 0;
let dir;
let bare;
let work;
let site;
let output;
let scratch;

/** Commits these files, and only these, to `site-data`. */
function push(files, before = () => {}) {
  for (const name of readdirSync(work)) if (name !== ".git") rmSync(join(work, name), { recursive: true, force: true });
  for (const [path, body] of Object.entries(files)) {
    mkdirSync(dirname(join(work, path)), { recursive: true });
    writeFileSync(join(work, path), body);
  }
  before();
  git(work, "add", "-A");
  git(work, "commit", "-q", "--allow-empty", "-m", "data");
  git(work, "push", "-q", "origin", "HEAD:site-data");
  return git(work, "rev-parse", "HEAD");
}
const envOf = (env) => ({ PATH: process.env.PATH, HOME: process.env.HOME, TMPDIR: scratch, GITHUB_OUTPUT: output, ...env });
const run = (script, { args = [], env = {} } = {}) => {
  rmSync(output, { force: true });
  const r = spawnSync("/bin/bash", [join(site, "scripts", script), ...args], { env: envOf(env), encoding: "utf8" });
  return { ...r, output: existsSync(output) ? readFileSync(output, "utf8") : "" };
};
const setOrigin = (to) => git(site, "remote", "set-url", "origin", to);
const fetchData = (opts) => run("fetch-site-data.sh", opts);
const at = (path) => join(site, "src/data", path);
const headOf = (branch) => git(bare, "rev-parse", branch);

beforeEach(() => {
  dir = join(tmp, String(n++));
  [bare, work, site, output, scratch] = ["bare.git", "work", "site", "output", "tmp"].map((x) => join(dir, x));
  mkdirSync(scratch, { recursive: true });
  git(dir, "init", "-q", "--bare", "-b", "main", bare);
  git(dir, "init", "-q", work);
  git(work, "remote", "add", "origin", bare);
  git(work, "commit", "-q", "--allow-empty", "-m", "the site's code");
  git(work, "push", "-q", "origin", "HEAD:main");
  git(work, "checkout", "-q", "--orphan", "site-data");
  git(dir, "init", "-q", site);
  git(site, "remote", "add", "origin", bare);
  mkdirSync(join(site, "scripts"));
  for (const f of ["fetch-site-data.sh", "assert-head-of-site-data.sh", "push-site-data.sh"]) copyFileSync(join(root, "scripts", f), join(site, "scripts", f));
  mkdirSync(at("report-moves"), { recursive: true });
  mkdirSync(at("analysis"));
  writeFileSync(at("report-moves/reports.json"), "from before");
  writeFileSync(at("report-moves/answer.json"), "from before");
  writeFileSync(at("analysis/JPM.json"), "from before");
});

describe("the fetch", () => {
  it("puts the files of the branch's head in place, whole, and names the commit", () => {
    const commit = push(GOOD);
    const r = fetchData();
    expect.soft(r.status, r.stderr).toBe(0);
    expect.soft(r.output).toBe(`commit=${commit}\n`);
    expect.soft(r.stdout).toContain(commit);
    expect.soft(readFileSync(at("report-moves/reports.json"), "utf8")).toBe(REPORTS);
    expect.soft(readFileSync(at("report-moves/answer.json"), "utf8")).toBe(ANSWER);
    // A record that is no longer in the data is no longer in the build.
    expect.soft(existsSync(at("analysis/JPM.json"))).toBe(false);
    expect.soft(judge(join(site, "src/data"), NOW).failures).toEqual([]);
    expect.soft(readdirSync(scratch)).toEqual([]);
  });

  it("carries a change of spacing alone through to a judged tree: the rehearsal of the first real run", () => {
    const first = push(GOOD);
    const spaced = push({ ...GOOD, "report-moves/answer.json": JSON.stringify(JSON.parse(ANSWER)) });
    expect.soft(spaced).not.toBe(first);
    expect.soft(fetchData({ args: [bare] }).output).toBe(`commit=${spaced}\n`);
    expect.soft(JSON.parse(readFileSync(at("report-moves/answer.json"), "utf8"))).toEqual(JSON.parse(ANSWER));
    expect.soft(judge(join(site, "src/data"), NOW).failures).toEqual([]);
  });

  it("stops when the branch cannot be read, and does not go on with the files that are here", () => {
    for (const to of [bare, join(tmp, "nowhere.git")]) {
      setOrigin(to);
      const r = fetchData();
      expect.soft(r.status, to).toBe(1);
      expect.soft(r.stderr).toContain("Could not read the site-data branch");
      expect.soft(r.output).toBe("");
    }
  });

  it("with --if-missing, leaves files that are here alone and unnamed, and fetches when either is gone", () => {
    push(GOOD);
    const here = fetchData({ args: ["--if-missing"] });
    expect.soft([here.status, here.stdout, here.output]).toEqual([0, "", ""]);
    expect.soft(readFileSync(at("report-moves/reports.json"), "utf8")).toBe("from before");
    for (const f of ["reports", "answer"]) {
      writeFileSync(at("report-moves/reports.json"), "from before");
      rmSync(at(`report-moves/${f}.json`));
      expect.soft(fetchData({ args: ["--if-missing"] }).status, f).toBe(0);
      expect.soft(readFileSync(at("report-moves/reports.json"), "utf8"), f).toBe(REPORTS);
    }
  });

  it("is what a new worktree's dev, build and test start with, and never goes over the commit CI fetched", () => {
    const { scripts } = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
    for (const k of ["predev", "prebuild", "pretest"]) expect.soft(scripts[k], k).toMatch(/^bash scripts\/fetch-site-data\.sh --if-missing( &&|$)/);
    expect.soft(readFileSync(join(root, ".gitignore"), "utf8")).toMatch(/\nsrc\/data\/report-moves\/\nsrc\/data\/analysis\/\n/);
    expect.soft(git(root, "ls-files", "src/data/report-moves", "src/data/analysis"), "one copy: none on main").toBe("");
  });

  it("in verify, refuses a site built from other data than it judges", () => {
    const old = push(GOOD);
    const commit = push({ ...GOOD, "report-moves/answer.json": `${ANSWER} ` });
    expect.soft(fetchData({ env: { BUILT_DATA: commit } }).status).toBe(0);
    for (const said of [old, "unknown"]) {
      const r = fetchData({ env: { BUILT_DATA: said } });
      expect.soft(r.status, said).toBe(1);
      expect.soft(r.stderr).toContain("Re-run all jobs");
    }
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
    const r = fetchData();
    expect.soft(r.status).toBe(1);
    expect.soft(r.stderr).toContain("Refusing");
    expect.soft(readFileSync(at("report-moves/reports.json"), "utf8")).toBe("from before");
  });

  it("refuses a link and an executable in the place of a file", () => {
    push(GOOD, () => {
      rmSync(join(work, "report-moves/answer.json"));
      symlinkSync("/etc/hosts", join(work, "report-moves/answer.json"));
    });
    expect.soft(fetchData().stderr).toContain("not a plain file");
    push(GOOD, () => execFileSync("chmod", ["+x", join(work, "report-moves/answer.json")]));
    expect.soft(fetchData().stderr).toContain("not a plain file");
  });

  it("refuses a commit with a report file missing, and an empty one", () => {
    push({ "report-moves/reports.json": REPORTS });
    expect.soft(fetchData().stderr).toContain("has no report-moves/answer.json");
    push({});
    expect.soft(fetchData().stderr).toContain("is empty");
  });
});

describe("the deploy's last look", () => {
  const look = (VERIFIED_DATA) => run("assert-head-of-site-data.sh", { env: { VERIFIED_DATA } });

  it("passes on the head, and refuses a commit the data has moved past: an old deploy run again after a figure was withdrawn", () => {
    push(GOOD);
    const withdrawn = push({ ...GOOD, "report-moves/answer.json": `${ANSWER} ` });
    expect.soft(look(withdrawn).status).toBe(0);
    push(GOOD);
    const r = look(withdrawn);
    expect.soft(r.status).toBe(1);
    expect.soft(r.stderr).toContain("it is now at");
  });

  it("refuses with no commit, and when the branch cannot be read", () => {
    const commit = push(GOOD);
    expect.soft(look("").status).toBe(1);
    git(bare, "update-ref", "-d", "refs/heads/site-data");
    expect.soft(look(commit).stderr).toContain("Could not read the head of the site-data branch");
    setOrigin(join(tmp, "nowhere.git"));
    expect.soft(look(commit).status).not.toBe(0);
  });
});

describe("the push", () => {
  let data;
  let message;
  beforeEach(() => {
    push(GOOD);
    [data, message] = [join(dir, "judged"), join(dir, "message.txt")];
    for (const f of ["report-moves", "analysis"]) mkdirSync(join(data, f), { recursive: true });
    for (const f of Object.keys(GOOD)) writeFileSync(join(data, f), "new\n");
    writeFileSync(join(data, "analysis/JPM.json"), "not this job's");
    writeFileSync(message, "Report moves: WFC 2027-01-14\n");
  });
  const send = (env = {}, args = [data, message, bare]) => run("push-site-data.sh", { args, env: { SITE_DATA_TOKEN: TOKEN, DATA_COMMIT: headOf("site-data"), ...env } });

  it("carries the two files and nothing else, onto the branch and not main, under a name that is nobody's", () => {
    const [before, code] = [headOf("site-data"), headOf("main")];
    const r = send();
    expect.soft(r.status, r.stderr).toBe(0);
    expect.soft(git(bare, "rev-parse", "site-data~1")).toBe(before);
    expect.soft(headOf("main")).toBe(code);
    expect.soft(git(bare, "ls-tree", "-r", "--name-only", "site-data").split("\n")).toEqual(["report-moves/answer.json", "report-moves/reports.json"]);
    expect.soft(git(bare, "show", "site-data:report-moves/answer.json")).toBe("new");
    expect.soft(git(bare, "log", "-1", "--format=%an <%ae>|%cn <%ce>|%B", "site-data")).toBe("twiceover-site-data <support@twiceover.io>|twiceover-site-data <support@twiceover.io>|Report moves: WFC 2027-01-14");
    expect.soft(readdirSync(scratch), "it leaves nothing behind").toEqual([]);
  });

  it("does nothing without a message, or when the data already holds it", () => {
    expect.soft(send().status).toBe(0);
    const after = headOf("site-data");
    expect.soft(send().stdout).toMatch(/already holds this/);
    rmSync(message);
    expect.soft(send({ SITE_DATA_TOKEN: "" }).stdout).toMatch(/Nothing to push/);
    expect.soft(headOf("site-data")).toBe(after);
  });

  it("stops when a person changed the data since, and when it has no token", () => {
    const made = headOf("site-data");
    const theirs = push({ ...GOOD, "report-moves/answer.json": `${ANSWER} ` });
    const r = send({ DATA_COMMIT: made });
    expect.soft(r.status).toBe(1);
    expect.soft(r.stderr).toMatch(/The next run starts from it/);
    expect.soft(send({ SITE_DATA_TOKEN: "" }).status).toBe(1);
    expect.soft(headOf("site-data")).toBe(theirs);
  });

  it("goes to this repository, and never by force", () => {
    const text = readFileSync(join(root, "scripts/push-site-data.sh"), "utf8");
    expect.soft(text).toContain('remote="${3:-https://github.com/linkinmal/twiceover-web.git}"');
    expect.soft(text.match(/ push .*/g)).toEqual([" push -q origin HEAD:refs/heads/site-data"]);
  });

  // Over HTTP, as GitHub is: reading is open, and a push is refused until it shows the token.
  it("shows the token when the server asks for it, and in no argument, address, file or line it prints", async () => {
    git(bare, "config", "http.receivepack", "true");
    const calls = [];
    const server = createServer((req, res) => {
      const [path, query = ""] = req.url.split("?");
      calls.push({ url: req.url, auth: req.headers.authorization });
      const writes = `${path}?${query}`.includes("git-receive-pack");
      if (writes && req.headers.authorization !== `Basic ${Buffer.from(`x-access-token:${TOKEN}`).toString("base64")}`) {
        res.writeHead(401, { "WWW-Authenticate": 'Basic realm="x"' }).end();
        return;
      }
      const cgi = spawn("git", ["http-backend"], {
        env: { PATH: process.env.PATH, GIT_PROJECT_ROOT: dir, GIT_HTTP_EXPORT_ALL: "1", PATH_INFO: path, QUERY_STRING: query, REQUEST_METHOD: req.method, CONTENT_TYPE: req.headers["content-type"] ?? "", HTTP_CONTENT_ENCODING: req.headers["content-encoding"] ?? "", GIT_PROTOCOL: req.headers["git-protocol"] ?? "", REMOTE_USER: "x" },
      });
      req.pipe(cgi.stdin);
      const out = [];
      cgi.stdout.on("data", (d) => out.push(d));
      cgi.on("close", () => {
        const all = Buffer.concat(out);
        const end = all.indexOf("\r\n\r\n");
        const headers = Object.fromEntries(all.subarray(0, end).toString().split("\r\n").map((l) => l.split(": ")));
        res.writeHead(Number(headers.Status?.slice(0, 3) ?? 200), headers).end(all.subarray(end + 4));
      });
    });
    await new Promise((done) => server.listen(0, "127.0.0.1", done));
    // A git in front of the real one that writes down what it was started with.
    const seen = join(dir, "arguments");
    const shim = join(dir, "shim");
    mkdirSync(shim);
    writeFileSync(join(shim, "git"), `#!/bin/sh\nprintf '%s\\n' "$*" >> '${seen}'\nexec '${execFileSync("which", ["git"], { encoding: "utf8" }).trim()}' "$@"\n`, { mode: 0o755 });
    const to = (token) =>
      new Promise((done) => {
        const args = [join(site, "scripts/push-site-data.sh"), data, message, `http://127.0.0.1:${server.address().port}/bare.git`];
        const p = spawn("/bin/bash", args, { env: envOf({ PATH: `${shim}${delimiter}${process.env.PATH}`, SITE_DATA_TOKEN: token, DATA_COMMIT: headOf("site-data") }) });
        let said = "";
        for (const s of [p.stdout, p.stderr]) s.on("data", (d) => (said += d));
        p.on("close", (status) => done({ status, said }));
      });
    try {
      const before = headOf("site-data");
      const wrong = await to("another-93817");
      expect.soft(wrong.status).not.toBe(0);
      expect.soft(headOf("site-data")).toBe(before);
      const right = await to(TOKEN);
      expect.soft(right.status, right.said).toBe(0);
      expect.soft(git(bare, "rev-parse", "site-data~1")).toBe(before);
      expect.soft(wrong.said + right.said + readFileSync(seen, "utf8") + calls.map((c) => c.url).join()).not.toMatch(/93817/);
      expect.soft(readFileSync(seen, "utf8")).toMatch(/ push -q origin/);
      expect.soft(calls.filter((c) => c.auth && !c.url.includes("receive-pack")), "the read needs none").toEqual([]);
      expect.soft(readdirSync(scratch)).toEqual([]);
    } finally {
      server.close();
    }
  }, 20000);
});

describe("a report through the whole path, with a made-up move", () => {
  it("goes in, the oldest goes out, the site's judge passes it, and it is what the next build fetches", () => {
    const from = push(GOOD);
    fetchData();
    const next = { t: "WFC", date: "2027-01-14", timing: "before the open", when: "bmo", url: "https://www.sec.gov/Archives/edgar/data/72971/000007297127000009/wfc-20270114.htm" };
    const files = Object.fromEntries(["found", "answers", "message", "look"].map((f) => [f, join(dir, f)]));
    writeFileSync(files.found, JSON.stringify({ rows: [next], look: [] }));
    writeFileSync(files.answers, JSON.stringify([{ ok: true, kind: "past-moves", source: "Tiingo", rows: [{ t: "WFC", date: "2027-01-14", when: "bmo", pct: 2.1 }], rehearsal: false }]));
    add(["--found", files.found, "--answers", files.answers, "--data", join(site, "src/data"), "--message", files.message, "--look", files.look], { log: () => {} });
    expect.soft(readFileSync(files.message, "utf8")).toBe("Report moves: WFC 2027-01-14\n");
    expect.soft(judge(join(site, "src/data"), NOW).failures).toEqual([]);
    const text = readFileSync(at("report-moves/reports.json"), "utf8");
    const written = JSON.parse(text);
    expect.soft(written.WFC.reports.map((r) => r.date)).toEqual(["2027-01-14", "2026-10-13", "2026-07-14", "2026-04-14"]);
    expect.soft(written.WFC.next).toEqual(DATA.reports.WFC.next);
    expect.soft(text).toBe(formatReports(written));
    expect.soft(readFileSync(at("report-moves/answer.json"), "utf8")).not.toMatch(/tiingo/i);
    expect.soft(run("push-site-data.sh", { args: [join(site, "src/data"), files.message, bare], env: { SITE_DATA_TOKEN: TOKEN, DATA_COMMIT: from } }).status).toBe(0);
    rmSync(at("report-moves"), { recursive: true });
    expect.soft(fetchData({ args: ["--if-missing"] }).output).toBe(`commit=${headOf("site-data")}\n`);
    expect.soft(readFileSync(at("report-moves/reports.json"), "utf8")).toBe(text);
  });
});
