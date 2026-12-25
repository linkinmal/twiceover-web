// Watches the live site across a deploy and says how many page loads would have come without their stylesheet or
// script (stock-analyst-platform#4368). For some seconds after `wrangler deploy` one reader's requests can be answered
// by two releases: the page by one, the files it names by the other, which does not have them.
//
//   node scripts/watch-deploy.mjs [--minutes 30] [--after 180] [--site https://twiceover.io] [/path ...]
//
// Start it before a deploy. Each second it asks for every page and for the files that release of the page names, each
// on a connection of its own. It asks with HEAD, which the site's own counts leave out (worker/index.js counts GET
// alone); the one GET per page and release, to read the names, is counted. It stops `--after` seconds after the last
// new release. A deploy that changes none of the pages it asks for is not seen.
import { request as http } from "node:http";
import { request as https } from "node:https";
import { pathToFileURL } from "node:url";

/** The files a page names: the stylesheets and scripts it needs, and the print sheets it shows without. */
export function filesOf(html) {
  const attr = (tag, name) => tag.match(new RegExp(`\\b${name}="([^"]+)"`))?.[1];
  const sheets = (html.match(/<link\b[^>]*>/g) ?? []).filter((t) => attr(t, "rel") === "stylesheet");
  const hrefs = (print) => sheets.filter((t) => (attr(t, "media") === "print") === print).map((t) => attr(t, "href"));
  const js = (html.match(/<script\b[^>]*>/g) ?? []).map((t) => attr(t, "src")).filter(Boolean);
  return { needs: [...hrefs(false), ...js], print: hrefs(true) };
}

/**
 * The loads of one page, judged once the watch is over. `releases` is what filesOf read, oldest first; a load is
 * `{ release, answers: { file: { status, etag } } }`. `old` is a load of the newest page that got a script an earlier
 * release had under the same name: a script's name does not change with its text, so only its tag tells.
 */
export function judge(releases, loads) {
  const last = {};
  for (const l of loads) for (const [f, a] of Object.entries(l.answers)) if (a.status === 200) last[f] = a.etag;
  const newest = releases.length - 1;
  const lacks = (files, l) => files.some((f) => l.answers[f]?.status !== 200);
  return {
    loads: loads.length,
    broken: loads.filter((l) => lacks(releases[l.release].needs, l)).length,
    old: loads.filter((l) => l.release === newest && newest > 0 && releases[newest].needs.some((f) => l.answers[f]?.status === 200 && l.answers[f].etag !== last[f])).length,
    unharmed: loads.filter((l) => !lacks(releases[l.release].needs, l) && lacks(releases[l.release].print, l)).length,
  };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** One request on a connection of its own. No answer reads as status 0. */
function ask(url, method = "HEAD") {
  return new Promise((resolve) => {
    const none = { status: 0, etag: null, place: "?", body: "" };
    const req = (url.startsWith("https:") ? https : http)(url, { method, agent: false, timeout: 8000 }, (res) => {
      let body = "";
      res.setEncoding("utf8");
      res.on("data", (d) => (body += d));
      res.on("error", () => resolve(none));
      res.on("end", () => resolve({ status: res.statusCode, etag: res.headers.etag ?? null, place: String(res.headers["cf-ray"] ?? "?").split("-").at(-1), body }));
    });
    req.on("timeout", () => req.destroy());
    req.on("error", () => resolve(none));
    req.end();
  });
}

async function main(argv) {
  const opt = (name, fallback) => (argv.includes(name) ? argv[argv.indexOf(name) + 1] : fallback);
  const site = opt("--site", "https://twiceover.io");
  const until = Date.now() + Number(opt("--minutes", 30)) * 60_000;
  const after = Number(opt("--after", 180)) * 1000;
  const given = argv.filter((a) => a.startsWith("/"));
  const pages = given.length ? given : ["/", "/blog", "/blog/tools/implied-move-from-a-straddle"];
  const releases = new Map(pages.map((p) => [p, []]));
  const loads = new Map(pages.map((p) => [p, []]));
  const refused = new Map();
  let changedAt = 0;
  const log = (...a) => console.log(new Date().toISOString(), ...a);

  while (Date.now() < until && !(changedAt && Date.now() - changedAt > after)) {
    const started = Date.now();
    await Promise.all(
      pages.map(async (page) => {
        const seen = releases.get(page);
        const answer = await ask(site + page);
        if (answer.status !== 200) {
          if (refused.get(page) !== answer.status) log(page, "answered", answer.status);
          return void refused.set(page, answer.status);
        }
        refused.delete(page);
        let release = seen.findIndex((r) => r.etag === answer.etag);
        if (release < 0) {
          const got = await ask(site + page, "GET");
          release = seen.findIndex((r) => r.etag === got.etag);
          if (release < 0) {
            release = seen.push({ etag: got.etag, ...filesOf(got.body) }) - 1;
            if (release) changedAt = Date.now();
            log(page, release ? "NEW RELEASE" : "now", got.etag, seen[release].needs.join(" "), seen[release].print.length ? `(print: ${seen[release].print.join(" ")})` : "");
          }
        }
        const { needs, print } = seen[release];
        const names = [...needs, ...print];
        const answers = Object.fromEntries(await Promise.all(names.map(async (n) => [n, await ask(site + n)])));
        loads.get(page).push({ release, answers });
        // By its place in the order seen: a release not met yet cannot be told from here, so "newest" would mislead.
        const which = `the page of release ${release + 1}`;
        const gone = (files) => files.filter((f) => answers[f].status !== 200).join(" ");
        if (gone(needs)) log(page, "BROKEN:", which, "without", gone(needs), `(${answer.place})`);
        else if (gone(print)) log(page, "shown whole:", which, "without its print sheet", gone(print), `(${answer.place})`);
        else if (release < seen.length - 1) log(page, "still served:", which, `(${answer.place})`);
      }),
    );
    await sleep(Math.max(0, 1000 - (Date.now() - started)));
  }
  for (const page of pages) {
    const r = judge(releases.get(page), loads.get(page));
    log(`${page}: ${releases.get(page).length} release(s), ${r.loads} loads; ${r.broken} without a file they need, ${r.old} with an earlier script, ${r.unharmed} without a print sheet and whole`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main(process.argv.slice(2));
