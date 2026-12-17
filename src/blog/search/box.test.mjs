/**
 * The box as a reader drives it: the real markup shape of SearchBox.astro, the real matcher, a small data module.
 * jsdom lays nothing out, so sizes and places are checked in a browser; this is what opens, what is offered, what
 * the keys do and what reaches a link.
 */
// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mount } from "./box.mjs";

const post = (u, t, over = {}) => ({ u: `/blog/${u}`, t, d: "2026-12-10", k: "post", c: "option-math", s: [], m: t.toLowerCase(), ...over });
const DATA = {
  posts: [
    post("oracle-cash", "Oracle and its free cash flow", { s: ["ORCL"], m: "oracle free cash flow orcl" }),
    post("play/coin", "Oracle coin game", { k: "game", m: "oracle coin game" }),
    post("earnings-week", "Earnings this week", { m: "earnings this week" }),
    post("nvidia-filing", "Nvidia files late", { s: ["NVDA"], m: "nvidia files late nvda" }),
    post("reading-filings", "Reading a 10-Q", { m: "reading a 10q" }),
    post("named-post", "The post that is named", { s: ["ORCL"], m: "the post that is named orcl" }),
  ],
  symbols: [["DAL", "DELTA AIR LINES, INC."], ["NVDA", "NVIDIA CORP"], ["ORCL", "ORACLE CORP"], ["TSLA", "Tesla, Inc."]],
  words: { stop: ["the", "is", "what"], plain: ["open"], everyday: [] },
  aliases: [],
  pages: [
    { u: "/pricing?utm_source=blog&utm_medium=search", t: "Pricing", w: ["pricing"] },
    { u: "/how-our-analysis-works?utm_source=blog&utm_medium=search", t: "How our analysis works", w: ["twiceover"] },
    { u: "/how-our-analysis-works?utm_source=blog&utm_medium=search#s-insiders", t: "Insiders", w: ["insider"] },
  ],
};
const HTML = `<div class="srch" data-search hidden><label for="blog-q">Search the blog</label><div class="s-box"><input id="blog-q" type="search" role="combobox" aria-expanded="false"></div><p class="vh" role="status"></p><template></template></div><p id="outside">x</p>`;
const SPARE = `<svg class="gm"></svg><a href="/blog/topic/option-math" data-topic="option-math" data-chip>How options are priced</a><a href="/blog/topic/earnings" data-topic="earnings" data-chip>Earnings</a>`;

let root, input, load, clicked;
const $ = (s) => root.querySelector(s);
const panel = () => $("#blog-q-pan");
const open = () => !!panel() && !panel().hidden;
const links = () => [...root.querySelectorAll('#blog-q-pan [role="option"]')].map((a) => a.getAttribute("href"));
const selected = () => $('[role="option"][aria-selected="true"]')?.getAttribute("href") ?? null;
const key = (k, more) => input.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true, ...more }));
const flush = () => new Promise((r) => setTimeout(r, 0));
async function type(value) {
  input.focus();
  input.value = value;
  input.dispatchEvent(new Event("input"));
  await flush();
}
const onClick = (e) => {
  const a = e.target.closest?.("a");
  if (a) clicked.push(a.getAttribute("href"));
  e.preventDefault();
};

beforeEach(() => {
  document.body.innerHTML = HTML;
  root = document.querySelector("[data-search]");
  root.querySelector("template").innerHTML = SPARE;
  input = $("input");
  clicked = [];
  load = vi.fn(async () => ({ default: DATA }));
  document.addEventListener("click", onClick, true);
  mount(root, load);
});
afterEach(() => document.removeEventListener("click", onClick, true));

describe("before the reader does anything", () => {
  it("shows the box, fetches nothing and draws no link", () => {
    expect.soft(root.hidden).toBe(false);
    expect.soft(load).not.toHaveBeenCalled();
    expect.soft(panel()).toBeNull();
  });
  it("fetches once on focus and still draws nothing, so no analysis link exists until something is typed", async () => {
    input.focus();
    await flush();
    input.blur();
    input.focus();
    await flush();
    expect.soft(load).toHaveBeenCalledTimes(1);
    expect.soft(panel()).toBeNull();
    input.value = "ORCL"; // restored by the browser, not typed
    input.dispatchEvent(new Event("focus"));
    await flush();
    expect.soft(panel()).toBeNull();
  });
});

describe("suggestions", () => {
  it("lists the posts, then the one stock, with the first row selected", async () => {
    await type("oracle");
    expect.soft(links()).toEqual(["/blog/oracle-cash", "/blog/play/coin", "/go/try?ticker=ORCL&utm_source=blog&utm_medium=search&utm_campaign=has-post"]);
    expect.soft(selected()).toBe("/blog/oracle-cash");
    expect.soft(input.getAttribute("aria-expanded")).toBe("true");
    expect.soft(input.getAttribute("aria-activedescendant")).toBe($('[aria-selected="true"]').id);
    expect.soft($(".s-go").getAttribute("rel")).toBe("nofollow");
    expect.soft($(".s-go small").textContent).toBe("ORACLE · opens in TwiceOver");
    expect.soft($(".s-k").textContent).toBe("Game");
    expect.soft([...root.querySelectorAll("mark")].map((m) => m.textContent)).toContain("Oracle");
    expect.soft($(".s-it .s-m").textContent).toBe("ORCL · How options are priced · 10 Dec 2026");
  });
  it("opens from two characters, or one that a post is about", async () => {
    await type("o");
    expect.soft(open()).toBe(false);
    await type("or");
    expect.soft(open()).toBe(true);
  });
  const GO = (symbol) => `/go/try?ticker=${symbol}&utm_source=blog&utm_medium=search&utm_campaign=no-post`;
  const TOPIC_LINKS = ["/blog/topic/option-math", "/blog/topic/earnings"];
  it.each([["$tsla", "TSLA"], ["delta", "DAL"]])("with no post for %s, offers the analysis and keeps the topics", async (query, symbol) => {
    await type(query);
    expect.soft($(".s-msg").textContent).toBe(`No post matches “${query}”.`);
    expect.soft($(".s-sub").textContent).toBe("Or pick a topic:");
    expect.soft(links()).toEqual([GO(symbol), ...TOPIC_LINKS]);
    expect.soft(selected()).toBe(GO(symbol));
    expect.soft(panel().classList.contains("has-go")).toBe(false); // the row is at the top, not sticky
  });
  it("moves from the analysis row through the topics and wraps", async () => {
    await type("delta");
    key("ArrowDown");
    expect.soft(selected()).toBe(TOPIC_LINKS[0]);
    key("ArrowUp");
    expect.soft(selected()).toBe(GO("DAL"));
    key("ArrowUp");
    expect.soft(selected()).toBe(TOPIC_LINKS[1]);
  });
  it("offers the topics when nothing matches, the query shown as typed and never as markup", async () => {
    await type('<img src=x onerror="1">');
    expect.soft($(".s-msg").textContent).toBe('No post matches “<img src=x onerror="1">”.');
    expect.soft($(".s-sub").textContent).toBe("Pick a topic:"); // R11: the hint no longer asks the reader to adapt
    expect.soft(root.querySelector("img")).toBeNull();
    expect.soft(links()).toEqual(["/blog/topic/option-math", "/blog/topic/earnings"]);
    expect.soft(selected()).toBeNull();
    expect.soft(input.hasAttribute("aria-activedescendant")).toBe(false);
  });
  it("closes when the box is cleared", async () => {
    await type("oracle");
    await type("");
    expect.soft(panel()).toBeNull();
    expect.soft(input.getAttribute("aria-expanded")).toBe("false");
    expect.soft(input.hasAttribute("aria-controls")).toBe(false);
  });
});

describe("keys and pointer", () => {
  it("moves through every option and wraps, and Enter presses the selected link", async () => {
    await type("oracle");
    key("ArrowDown");
    expect.soft(selected()).toBe("/blog/play/coin");
    key("ArrowDown");
    key("ArrowDown");
    expect.soft(selected()).toBe("/blog/oracle-cash");
    key("ArrowUp");
    expect.soft(selected()).toContain("/go/try");
    key("Enter");
    expect.soft(clicked).toEqual(["/go/try?ticker=ORCL&utm_source=blog&utm_medium=search&utm_campaign=has-post"]);
  });
  it("does nothing on Enter when nothing is selected, or while an input method is composing", async () => {
    await type("zzqx");
    key("Enter");
    await type("oracle");
    key("Enter", { isComposing: true });
    expect.soft(clicked).toEqual([]);
  });
  it("Escape closes and keeps the text, a second clears it; an arrow reopens", async () => {
    await type("oracle");
    key("Escape");
    expect.soft(open()).toBe(false);
    expect.soft(input.value).toBe("oracle");
    key("ArrowDown");
    expect.soft(open()).toBe(true);
    key("Escape");
    key("Escape");
    expect.soft(input.value).toBe("");
    expect.soft(panel()).toBeNull();
  });
  it("closes on Tab and on a press outside, and comes back on focus", async () => {
    await type("oracle");
    key("Tab");
    expect.soft(open()).toBe(false);
    input.dispatchEvent(new Event("focus"));
    expect.soft(open()).toBe(true);
    document.querySelector("#outside").click();
    expect.soft(open()).toBe(false);
  });
});

describe("the status line", () => {
  it("is spoken half a second after typing stops", async () => {
    await type("oracle");
    const status = $('[role="status"]');
    expect.soft(status.textContent).toBe("");
    await new Promise((r) => setTimeout(r, 550));
    expect.soft(status.textContent).toBe("2 results, then Analyze ORCL in TwiceOver. The first is selected.");
  });
});

describe("when the data is slow or does not come", () => {
  const remount = (next) => {
    document.body.innerHTML = HTML;
    root = document.querySelector("[data-search]");
    root.querySelector("template").innerHTML = SPARE;
    input = $("input");
    mount(root, next);
  };
  it("says Loading until it arrives, then draws what was typed", async () => {
    let arrive;
    remount(() => new Promise((r) => (arrive = r)));
    await type("oracle");
    expect.soft($(".s-wait").textContent).toBe("Loading…");
    key("Enter");
    expect.soft(clicked).toEqual([]);
    arrive({ default: DATA });
    await flush();
    expect.soft(links()[0]).toBe("/blog/oracle-cash");
  });
  it("says so and offers the topics when it fails, and tries again on the next focus", async () => {
    const next = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValue({ default: DATA });
    remount(next);
    await type("oracle");
    expect.soft($(".s-msg").textContent).toBe("Search could not load.");
    expect.soft(links()).toEqual(["/blog/topic/option-math", "/blog/topic/earnings"]);
    expect.soft(next).toHaveBeenCalledTimes(1);
    input.blur();
    input.focus();
    await flush();
    expect.soft(next).toHaveBeenCalledTimes(2);
    expect.soft(links()[0]).toBe("/blog/oracle-cash");
  });
});

// The matching pass (16 Dec, #4725; build reference 7.3).
describe("a stock with other words, and our own pages", () => {
  const GO = (symbol, campaign) => `/go/try?ticker=${symbol}&utm_source=blog&utm_medium=search&utm_campaign=${campaign}`;
  it("tsla earnings: the analysis first and selected, then the posts on the other words under their label", async () => {
    await type("tsla earnings");
    expect.soft(root.querySelector(".s-msg")).toBeNull(); // R14: the label says it
    expect.soft(panel().firstElementChild.classList.contains("s-go")).toBe(true);
    expect.soft($(".s-lab").textContent).toBe("Posts on “earnings”:");
    expect.soft(links()).toEqual([GO("TSLA", "has-post"), "/blog/earnings-week"]);
    expect.soft(selected()).toBe(GO("TSLA", "has-post"));
    expect.soft(panel().classList.contains("has-go")).toBe(false); // at the top, not sticky
    expect.soft(root.querySelector('[role="status"]').textContent).toBe("");
    await new Promise((r) => setTimeout(r, 550));
    expect.soft(root.querySelector('[role="status"]').textContent).toMatch(/^Analyze TSLA in TwiceOver is selected\. 1 post on earnings follows\.$/);
  });
  it.each([["tsla - earnings", "“earnings”"], ["tsla-earnings", "“earnings”"], ["TSLA Earnings", "“Earnings”"], ["tsla & earnings", "“earnings”"]])("%s labels the other words %s", async (query, label) => {
    await type(query);
    expect($(".s-lab").textContent).toBe(`Posts on ${label}:`);
  });
  it("earnings insider: the posts on the word outside the page phrase under its label, then the page row", async () => {
    await type("earnings insider");
    expect.soft(root.querySelector(".s-msg")).toBeNull();
    expect.soft($(".s-lab").textContent).toBe("Posts on “earnings”:");
    expect.soft(links()).toEqual(["/blog/earnings-week", "/how-our-analysis-works?utm_source=blog&utm_medium=search#s-insiders"]);
    expect.soft(selected()).toBe("/blog/earnings-week");
    await new Promise((r) => setTimeout(r, 550));
    expect.soft(root.querySelector('[role="status"]').textContent).toBe("1 post on earnings, then Insiders. The first is selected.");
  });
  it("nvda insider: the posts on the stock, the page row, then the analysis, all in the status line", async () => {
    await type("nvda insider");
    expect.soft(links()).toEqual(["/blog/nvidia-filing", "/how-our-analysis-works?utm_source=blog&utm_medium=search#s-insiders", GO("NVDA", "has-post")]);
    await new Promise((r) => setTimeout(r, 550));
    expect.soft(root.querySelector('[role="status"]').textContent).toBe("1 post on NVDA, then Insiders, then Analyze NVDA in TwiceOver. The first is selected.");
  });
  it("tsla earnings insider: the analysis first, then the posts on earnings and the page row, all in the status line", async () => {
    await type("tsla earnings insider");
    expect.soft(links()).toEqual([GO("TSLA", "has-post"), "/blog/earnings-week", "/how-our-analysis-works?utm_source=blog&utm_medium=search#s-insiders"]);
    await new Promise((r) => setTimeout(r, 550));
    expect.soft(root.querySelector('[role="status"]').textContent).toBe("Analyze TSLA in TwiceOver is selected. 1 post on earnings, then Insiders, follow.");
  });
  it("insider alone is its page row", async () => {
    await type("insider");
    expect(links()).toEqual(["/how-our-analysis-works?utm_source=blog&utm_medium=search#s-insiders"]);
  });
  it("tsla 10 q: the form number reads as one word in the label", async () => {
    await type("tsla 10 q");
    expect.soft($(".s-lab").textContent).toBe("Posts on “10q”:");
    expect.soft(links()).toEqual([GO("TSLA", "has-post"), "/blog/reading-filings"]);
  });
  it("nvda earnings: the posts on the stock under its symbol first, the analysis last and sticky", async () => {
    await type("NVDA earnings");
    expect.soft(root.querySelector(".s-msg")).toBeNull();
    expect.soft(panel().firstElementChild.classList.contains("s-lab")).toBe(true);
    expect.soft($(".s-lab").textContent).toBe("Posts on NVDA:");
    expect.soft(links()).toEqual(["/blog/nvidia-filing", GO("NVDA", "has-post")]);
    expect.soft(selected()).toBe("/blog/nvidia-filing");
    expect.soft(panel().classList.contains("has-go")).toBe(true);
    await new Promise((r) => setTimeout(r, 550));
    expect.soft(root.querySelector('[role="status"]').textContent).toBe("1 post on NVDA, then Analyze NVDA in TwiceOver. The first is selected.");
  });
  it("shows a page of ours under the posts that match, as a TwiceOver page, and no stock", async () => {
    await type("pricing");
    expect.soft(links()).toEqual(["/pricing?utm_source=blog&utm_medium=search"]);
    expect.soft($(".s-it .s-m .s-k").textContent).toBe("TwiceOver page");
    expect.soft($(".s-it .s-m").textContent).toBe("TwiceOver page");
    expect.soft(selected()).toBe("/pricing?utm_source=blog&utm_medium=search");
    expect.soft(root.querySelector(".s-go, .s-cnt, mark")).toBeNull();
  });
  it("names the page a section belongs to", async () => {
    await type("insider");
    expect.soft($(".s-it .s-t").textContent).toBe("Insiders");
    expect.soft($(".s-it .s-m").textContent).toBe("TwiceOver pageHow our analysis works");
  });
  it("drops filler, so a question finds its post", async () => {
    await type("what is the oracle");
    expect.soft(links()[0]).toBe("/blog/oracle-cash");
  });
});

describe("two boxes on one page (R10)", () => {
  it("keeps their ids apart and opens one panel at a time", async () => {
    const second = document.createElement("div");
    second.innerHTML = HTML.replace(/blog-q/g, "blog-q-end").replace("data-search", "data-search data-end").replace('<p id="outside">x</p>', "");
    document.body.append(second);
    const root2 = second.querySelector("[data-search]");
    root2.querySelector("template").innerHTML = SPARE;
    mount(root2, load);
    await type("oracle");
    expect.soft(open()).toBe(true);
    const input2 = root2.querySelector("input");
    input2.focus();
    input2.value = "oracle";
    input2.dispatchEvent(new Event("input"));
    await flush();
    const pan2 = root2.querySelector("#blog-q-end-pan");
    expect.soft(pan2 && !pan2.hidden).toBe(true);
    expect.soft(open()).toBe(false);
    const ids = [...document.querySelectorAll("[id]")].map((e) => e.id);
    expect.soft(new Set(ids).size).toBe(ids.length);
  });
});

// On a game or tool page the end box sits just above the footer: the page grows at its foot so the jump still lands.
describe("the end box on a short page", () => {
  it("brings its block to 8 px from the top, and gives the room back when the panel closes", async () => {
    document.body.innerHTML = HTML.replace(/blog-q/g, "blog-q-end").replace("data-search", "data-search data-end");
    const box = document.querySelector("[data-search]");
    box.querySelector("template").innerHTML = SPARE;
    let y = 580; // at the bottom of a 1000 px page in a 420 px window (a phone with its keyboard up)
    const pad = () => parseFloat(document.querySelector(".s-pad")?.style.height || "0");
    const height = () => 1000 + pad();
    Object.defineProperty(document.documentElement, "scrollHeight", { configurable: true, get: height });
    Object.defineProperty(window, "scrollY", { configurable: true, get: () => y });
    Object.defineProperty(window, "innerHeight", { configurable: true, value: 420 });
    const scrollBy = vi.spyOn(window, "scrollBy").mockImplementation((x, d) => (y = Math.max(0, Math.min(height() - 420, y + d))));
    box.getBoundingClientRect = () => ({ top: 900 - y, bottom: 960 - y });
    box.querySelector(".s-box").getBoundingClientRect = () => ({ top: 910 - y, bottom: 954 - y });
    mount(box, load);
    const field = box.querySelector("input");
    field.focus();
    field.value = "oracle";
    field.dispatchEvent(new Event("input"));
    await flush();
    expect.soft(box.getBoundingClientRect().top).toBe(8);
    field.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    expect.soft(document.querySelector(".s-pad")).toBeNull();
    scrollBy.mockRestore();
    delete document.documentElement.scrollHeight;
  });
});

// R7 in the panel (build reference 7.3): say what was read; a stock only when the corrected query names it.
describe("one wrong letter, in the panel", () => {
  const GO = (symbol) => `/go/try?ticker=${symbol}&utm_source=blog&utm_medium=search&utm_campaign=has-post`;
  it("nvdia: says what it read, lists its posts, and offers the stock last and sticky", async () => {
    await type("nvdia");
    expect.soft(root.querySelector(".s-msg")).toBeNull();
    expect.soft($(".s-lab").textContent).toBe("Posts on “nvidia”:");
    expect.soft(links()).toEqual(["/blog/nvidia-filing", GO("NVDA")]);
    expect.soft(selected()).toBe("/blog/nvidia-filing");
    expect.soft(panel().classList.contains("has-go")).toBe(true);
    await new Promise((r) => setTimeout(r, 550));
    expect.soft(root.querySelector('[role="status"]').textContent).toBe("1 post on nvidia, then Analyze NVDA in TwiceOver. The first is selected.");
  });
  it("naked: read as named, its post listed, and no stock the post merely declares", async () => {
    await type("naked");
    expect.soft($(".s-lab").textContent).toBe("Posts on “named”:");
    expect.soft(links()).toEqual(["/blog/named-post"]);
    expect.soft(root.querySelector(".s-go")).toBeNull();
  });
});

// R12 and R14 in the panel: some of the words matched and no stock; their posts under their label, no "No post matches".
describe("some of the words matched", () => {
  it("labels the posts with the words that matched, as typed", async () => {
    await type("why did Reading zzqx go");
    expect.soft(root.querySelector(".s-msg")).toBeNull();
    expect.soft($(".s-lab").textContent).toBe("Posts on “Reading”:");
    expect.soft(links()).toEqual(["/blog/reading-filings"]);
    await new Promise((r) => setTimeout(r, 550));
    expect.soft(root.querySelector('[role="status"]').textContent).toBe("1 post on Reading. The first is selected.");
  });
});
