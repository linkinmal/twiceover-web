/**
 * The blog search's build rules (ADR 1197), each shown failing on the thing it exists to stop. The clean case is
 * the real bundle, built here from the source, so a rule that stops matching the code is seen.
 */
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { buildSearchScript } from "../scripts/build-blog-scripts.mjs";
import { JSDOM } from "jsdom";
import { deriveBlogScripts, searchBoxFailures, searchBundleFailures, searchDataFailures, searchWeightFailures, sitePageFailures } from "./content-rules.mjs";

let bundle = "";
beforeAll(async () => {
  const out = mkdtempSync(join(tmpdir(), "search-bundle-"));
  await buildSearchScript({ outDir: out });
  bundle = readFileSync(join(out, "blog-search.js"), "utf8");
});
const failing = (js) => searchBundleFailures(js).join("\n");

describe("the search bundle", () => {
  it("as built, passes every rule", () => {
    expect(searchBundleFailures(bundle)).toEqual([]);
  });

  it.each([
    'fetch("/x")', "new XMLHttpRequest()", "navigator.sendBeacon(u)", "new WebSocket(u)", "new EventSource(u)",
    "location.assign(u)", "window.open(u)", "document.cookie = 1", "localStorage.a = 1", "sessionStorage.a = 1", "eval(x)",
    'el.innerHTML = q', "el.outerHTML = q", 'el.insertAdjacentHTML("beforeend", q)', "document.write(q)", "f.srcdoc = q",
    'a.href = "javascript:void 0"', 'el.setAttribute("onclick", q)', "el.onclick = go", "f.submit()", "f.requestSubmit()",
  ])("fails when it holds %s", (bad) => {
    expect(failing(`${bundle}\n${bad};`)).not.toBe("");
  });

  it("fails a second import, another import, or none", () => {
    expect.soft(failing(`${bundle}\nimport("/js/other.js");`)).toMatch(/must import one thing/);
    expect.soft(failing(bundle.replace("/js/blog-search-index.js", "/js/other.js"))).toMatch(/must import one thing/);
    expect.soft(failing(bundle.replace(/import\("\/js\/blog-search-index\.js"\)/, "null"))).toMatch(/must import one thing/);
  });

  it("fails a second place that presses a link", () => {
    expect(failing(`${bundle}\nfirst.click();`)).toMatch(/exactly one place/);
  });

  it("fails an app address built anywhere but the one function, or built any other way", () => {
    expect.soft(failing(`${bundle}\nconst u = "/go/try?" + q;`)).toMatch(/outside analysisHref/);
    expect.soft(failing(`${bundle}\nconst u = { ticker: q };`)).toMatch(/outside analysisHref/);
    expect.soft(failing(`${bundle}\nfunction analysisHref(symbol, hasPost) {\n  return symbol;\n}`)).toMatch(/exactly one function/);
    // The bundle is whitespace-minified (ADR 1197 Decision 8), so it holds the squashed forms.
    expect.soft(bundle).toContain('hasPost?"has-post":"no-post"');
    expect.soft(failing(bundle.replace('["utm_medium","search"]', '["utm_medium",typed]'))).toMatch(/analysisHref must hold/);
    expect.soft(failing(bundle.replace("`/go/try?${query}`", '"/go/try?ticker="+symbol'))).toMatch(/analysisHref must hold/);
    expect.soft(failing(bundle.replace('hasPost?"has-post":"no-post"', "typed"))).toMatch(/analysisHref must hold/);
  });

  // Security's condition on #4725: with no line breaks, "outside the function" is still outside it.
  it("finds the function's end by its braces, so a second address on the same line fails", () => {
    const [head, tail] = bundle.split(/(?<=return`\/go\/try\?\$\{query\}`\})/);
    expect.soft(tail, "the split found the function's end").toBeDefined();
    expect.soft(failing(`${head}const v="utm_x";${tail}`)).toMatch(/utm_.* outside analysisHref/);
    expect.soft(failing(`${head}const v="/go/try";${tail}`)).toMatch(/outside analysisHref|exactly once/);
    expect.soft(failing(bundle.replace("function analysisHref(symbol,hasPost){", "function analysisHref(symbol, hasPost) {\n"))).toBe("");
  });
});

describe("the data module", () => {
  const row = { u: "/blog/a-post", t: "T", d: "2026-10-01", k: "post", c: "option-math", s: ["ORCL"], m: "t" };
  const LISTS = { stop: ["the"], plain: ["open"], everyday: ["market"], cue: ["hood"], topic: ["kelly"] };
  const module_ = (posts, symbols = [["ORCL", "ORACLE CORP"]], more = {}) =>
    `export default ${JSON.stringify({ posts, symbols, words: LISTS, aliases: [["oracle corp", "ORCL"]], pages: [], ...more })};`;
  const check = (text, pages = ["/blog/a-post"]) => searchDataFailures(text, pages).join("\n");

  it("passes plain data whose rows are the built pages", () => {
    expect(check(module_([row]))).toBe("");
  });
  it("fails anything that is more than data", () => {
    for (const text of [`${module_([row])}fetch("/x");`, "export default make();", "export default {posts:[]};", ""]) expect.soft(check(text), text).toMatch(/nothing else/);
    expect.soft(check('export default {"posts":[],"symbols":[],"run":"x"};', [])).toMatch(/nothing else/);
    expect.soft(check(module_([row], undefined, { run: "x" }))).toMatch(/nothing else/);
    expect.soft(check(module_([row], undefined, { words: { stop: ["two words"], plain: [], everyday: [], cue: [], topic: [] } }))).toMatch(/single lower-case words/);
    expect.soft(check(module_([row], undefined, { aliases: [["coke", "KO"]] }))).toMatch(/a listed symbol/);
    expect.soft(check(module_([row], undefined, { aliases: Array.from({ length: 61 }, () => ["x", "ORCL"]) }))).toMatch(/at most 60/);
    expect.soft(check(module_([{ ...row, extra: "x" }]))).toMatch(/another shape/);
    expect.soft(check(module_([row], [["ORCL"]]))).toMatch(/pair of strings/);
  });
  it("fails a row that leaves the blog", () => {
    for (const u of ["https://evil.test/blog/a", "//evil.test/x", "javascript:alert(1)", "/go/try?ticker=X", "/blog/a?x=1"]) {
      expect.soft(check(module_([{ ...row, u }]), [u]), u).toMatch(/is not a blog path/);
    }
  });
  it("fails a page with no row, a row with no page (a scheduled post has none), and two rows for one page", () => {
    expect.soft(check(module_([]))).toMatch(/has a page and no row/);
    expect.soft(check(module_([row, { ...row, u: "/blog/tomorrows-post" }]))).toMatch(/tomorrows-post has no built page/);
    expect.soft(check(module_([row, row]))).toMatch(/share an address/);
  });
});

describe("the weight budgets", () => {
  // Text gzip cannot shrink, so the size is what it says.
  let seed = 1;
  const noise = (n) => Array.from({ length: n }, () => String.fromCharCode(33 + ((seed = (seed * 48271) % 2147483647) % 90))).join("");
  const data = (posts, rest = "") => `export default ${JSON.stringify({ posts: [posts], symbols: [rest] })};`;

  it("passes small files and names the part that is over", () => {
    expect.soft(searchWeightFailures({ bundle: "x", data: data("x") })).toEqual([]);
    expect.soft(searchWeightFailures({ bundle: noise(9000), data: data("x") }).join()).toMatch(/search bundle is/);
    expect.soft(searchWeightFailures({ bundle: "x", data: data(noise(60000)) }).join()).toMatch(/search posts is/);
    expect.soft(searchWeightFailures({ bundle: "x", data: data("x", noise(240000)) }).join()).toMatch(/search data is/);
  });
});

describe("the reserved playable slugs", () => {
  it.each(["search", "search-index"])("a playable may not be called %s: its bundle would overwrite the search's file", (slug) => {
    const dir = mkdtempSync(join(tmpdir(), "playables-"));
    mkdirSync(join(dir, slug));
    writeFileSync(join(dir, slug, "client.mjs"), "");
    expect(() => deriveBlogScripts(dir)).toThrow(/reserved for the blog search/);
  });
});

describe("the site pages search offers (R9; ADR 1197 Decision 7)", () => {
  const BUILT = { "/how-our-analysis-works": '<h2 id="s-insiders">Insiders</h2>', "/pricing": "<p>Plans</p>", "/app": "<p>App</p>", "/your-portfolio": "<p>Book</p>" };
  const read = (path) => BUILT[path] ?? null;
  const TAG = "?utm_source=blog&utm_medium=search";
  const page = (u, t = "Pricing") => ({ u, t, w: ["pricing"] });
  const check = (pages, readPage = read) => sitePageFailures(pages, readPage).join("\n");

  it("passes the four paths with the tag, and an anchor the page holds", () => {
    expect(check([page(`/pricing${TAG}`), page(`/how-our-analysis-works${TAG}#s-insiders`, "Insiders"), page(`/app${TAG}`), page(`/your-portfolio${TAG}`)])).toBe("");
  });
  it("fails any other address, a missing tag, an app link or an anchor the page lacks", () => {
    for (const u of ["/terms" + TAG, "/pricing", `/pricing${TAG}&ticker=X`, "/go/try?ticker=NVDA", `https://evil.test/pricing${TAG}`, "/blog/a", `/pricing${TAG}#x`])
      expect.soft(check([page(u)]), u).toMatch(/is not one of/);
    expect.soft(check([page(`/how-our-analysis-works${TAG}#s-nowhere`)])).toMatch(/has no id s-nowhere/);
    expect.soft(check([page(`/app${TAG}`)], () => null)).toMatch(/is not built/);
  });
  it("fails a label a reader would read as advice, more than 8 rows, and another shape", () => {
    expect.soft(check([page(`/pricing${TAG}`, "Buy now")])).toMatch(/holds/);
    expect.soft(check([page(`/pricing${TAG}`, "Our pick")])).toMatch(/holds/);
    expect.soft(check(Array.from({ length: 9 }, () => page(`/pricing${TAG}`)))).toMatch(/over 8/);
    expect.soft(check([{ u: `/pricing${TAG}`, t: "P", w: ["p"], on: "x" }])).toMatch(/another shape/);
  });
});

describe("the search box, per instance (ADR 1197 Decision 7)", () => {
  const box = (id, { end = false, name = "", hidden = true } = {}) =>
    `<div class="srch" role="search" data-search${end ? " data-end" : ""}${hidden ? " hidden" : ""}><label for="${id}">Search</label><input id="${id}" type="search"${name ? ` name="${name}"` : ""}><p role="status"></p></div>`;
  const doc = (body) => new JSDOM(`<!DOCTYPE html><body>${body}</body>`).window.document;
  const check = (body, endAllowed = true) => searchBoxFailures(doc(body), "blog/a/index.html", endAllowed).join("\n");

  it("passes the bar's box and, on a post, one at the end", () => {
    expect(check(box("blog-q") + box("blog-q-end", { end: true }))).toBe("");
  });
  it("fails a named input, a box in a form, a shared id, a shown box, and an end box where none belongs", () => {
    expect.soft(check(box("blog-q", { name: "q" }))).toMatch(/no name/);
    expect.soft(check(`<form action="/go/try">${box("blog-q")}</form>`)).toMatch(/no form/);
    expect.soft(check(box("blog-q") + box("blog-q", { end: true }))).toMatch(/not unique/);
    expect.soft(check(box("blog-q", { hidden: false }))).toMatch(/hidden until/);
    expect.soft(check(box("blog-q") + box("blog-q-end", { end: true }), false)).toMatch(/only a post, game or tool page/);
    expect.soft(check(box("blog-q") + box("blog-q-2"))).toMatch(/2 bar search boxes/);
  });
});
