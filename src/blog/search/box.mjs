/**
 * box — the blog's search box and its suggestion panel (ADR 1197; design build reference
 * blog-search-4725-2026-12-16 §7). An ARIA combobox: focus stays in the field, the options are plain links.
 * Everything is drawn with createElement and textContent, or cloned from the page's own <template>. The only
 * navigation is a link's own, and Enter presses the selected link.
 */
import { companyName, marks, namesSymbol, search } from "./match.mjs";

const MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");
const day = (d) => {
  const [y, m, n] = d.split("-");
  return `${Number(n)} ${MONTHS[m - 1]} ${y}`;
};
const many = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

function el(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
}

/** The one place the bundle builds an address into the app (ADR 1197 Decision 6, Security's condition). */
function analysisHref(symbol, hasPost) {
  const query = new URLSearchParams([["ticker", symbol], ["utm_source", "blog"], ["utm_medium", "search"], ["utm_campaign", hasPost ? "has-post" : "no-post"]]);
  return `/go/try?${query}`;
}

/**
 * @param {HTMLElement} root the box's wrapper, `hidden` until now
 * @param {() => Promise<{default: {posts: object[], symbols: [string, string][]}}>} load fetches the data module
 */
export function mount(root, load) {
  const input = root.querySelector("input");
  const field = root.querySelector(".s-box");
  const said = root.querySelector('[role="status"]');
  const spare = root.querySelector("template").content;
  const topics = [...spare.querySelectorAll("a[data-topic]")];
  const label = new Map(topics.map((a) => [a.getAttribute("data-topic"), a.textContent]));
  const chipLinks = topics.filter((a) => a.hasAttribute("data-chip"));

  let data = null;
  let names = null;
  let pending = null;
  let failed = false;
  let panel = null;
  let active = -1;
  let typed = false; // the reader has typed: nothing is drawn before that, and so no analysis link
  let wanted = false; // the panel should be open: false once it is dismissed
  let timer = 0;
  let ids = 0;

  function fetchData() {
    if (data || pending) return;
    failed = false;
    pending = load()
      .then(
        (m) => {
          data = m.default;
          names = new Map(data.symbols);
        },
        () => {
          failed = true;
        },
      )
      .then(() => {
        pending = null;
        if (typed) draw();
      });
  }

  const option = (a) => {
    a.setAttribute("role", "option");
    a.id = `blog-s-${++ids}`;
    a.tabIndex = -1;
    return a;
  };

  const marked = (text, query) => marks(text, query).map(([piece, hit]) => (hit ? el("mark", "", piece) : piece));

  function row(post, query) {
    const a = option(el("a", "s-it"));
    a.href = post.u;
    const title = el("span", "s-t");
    title.append(...marked(post.t, query));
    const meta = el("span", "s-m");
    if (post.k !== "post") meta.append(el("span", "s-k", post.k === "game" ? "Game" : "Tool"));
    const parts = [];
    if (post.s.length) {
      const symbols = el("span");
      post.s.slice(0, 4).forEach((s, i) => {
        const symbol = el("span", "s-sym");
        symbol.append(namesSymbol(query, s, names.get(s)) ? el("mark", "", s) : s);
        symbols.append(i ? " " : "", symbol);
      });
      parts.push(symbols);
    }
    parts.push(label.get(post.c) ?? "", `${post.k === "post" ? "" : "Updated "}${day(post.d)}`);
    parts.forEach((part, i) => meta.append(i ? " · " : "", part));
    a.append(title, meta);
    const li = el("li");
    li.setAttribute("role", "none");
    li.append(a);
    return li;
  }

  function analysisRow([symbol, name], hasPost) {
    const a = option(el("a", "s-go"));
    a.href = analysisHref(symbol, hasPost);
    a.rel = "nofollow";
    const head = el("b", "", "Analyze ");
    head.append(el("span", "s-sym", symbol));
    const arrow = el("i", "", "→");
    arrow.setAttribute("aria-hidden", "true");
    a.append(spare.querySelector("svg").cloneNode(true), head, el("small", "", `${companyName(name)} · opens in TwiceOver`), arrow);
    return a;
  }

  function chips() {
    const wrap = el("div", "s-chips");
    wrap.append(...chipLinks.map((a) => option(a.cloneNode(true))));
    return wrap;
  }

  /** What the panel holds for what is in the box, or null when there is nothing to show. */
  function content() {
    const body = input.value.trim().replace(/^\$/, "").trim();
    if (!body) return null;
    if (!data) {
      if (body.length < 2) return null;
      if (!failed) return { nodes: [el("p", "s-wait", "Loading…")], line: "Loading.", first: -1 };
      return {
        nodes: [el("p", "s-msg", "Search could not load."), el("p", "s-sub", "Pick a topic instead:"), chips()],
        line: `Search could not load. ${many(chipLinks.length, "topic")} follow.`,
        first: -1,
      };
    }
    const { open, words, posts, stock } = search(input.value, data);
    if (!open) return null;
    if (posts.length) {
      const nodes = [];
      if (posts.length >= 4) {
        const count = el("p", "s-cnt", many(posts.length, "result"));
        count.setAttribute("aria-hidden", "true");
        nodes.push(count);
      }
      const list = el("ul");
      list.setAttribute("role", "presentation");
      list.append(...posts.map((p) => row(p, words)));
      nodes.push(list);
      if (stock) nodes.push(analysisRow(stock, true));
      const then = stock ? `, then Analyze ${stock[0]} in TwiceOver` : "";
      return { nodes, line: `${many(posts.length, "result")}${then}. The first is selected.`, first: 0 };
    }
    // With no post the topics stay, stock or not: "delta" may mean the Greek and not the airline (design 7.3).
    const none = el("p", "s-msg", `No post matches “${input.value.trim()}”.`);
    const follow = `${many(chipLinks.length, "topic")} follow.`;
    if (stock) {
      return {
        nodes: [none, analysisRow(stock, false), el("p", "s-sub", "Or pick a topic:"), chips()],
        line: `No post matches. Analyze ${stock[0]} in TwiceOver is selected. ${follow}`,
        first: 0,
      };
    }
    return {
      nodes: [none, el("p", "s-sub", "Try a stock symbol or one word, or pick a topic:"), chips()],
      line: `No post matches. ${follow}`,
      first: -1,
    };
  }

  const isOpen = () => panel !== null && !panel.hidden;
  const options = () => (isOpen() ? [...panel.querySelectorAll('[role="option"]')] : []);

  function select(index, reveal) {
    active = index;
    const list = options();
    list.forEach((o, i) => {
      o.classList.toggle("on", i === index);
      o.setAttribute("aria-selected", String(i === index));
    });
    if (!list[index]) return input.removeAttribute("aria-activedescendant");
    input.setAttribute("aria-activedescendant", list[index].id);
    if (reveal) list[index].scrollIntoView?.({ block: "nearest" });
  }

  // The panel ends above the phone's keyboard, and at 460 px.
  function fit() {
    if (!isOpen()) return;
    const view = window.visualViewport;
    const foot = view ? view.offsetTop + view.height : window.innerHeight;
    panel.style.maxHeight = `${Math.max(120, Math.min(460, foot - panel.getBoundingClientRect().top - 8))}px`;
  }

  function show() {
    panel.hidden = false;
    input.setAttribute("aria-expanded", "true");
    input.setAttribute("aria-controls", panel.id);
    fit();
    select(active);
  }

  function hide() {
    if (panel) panel.hidden = true;
    input.setAttribute("aria-expanded", "false");
    input.removeAttribute("aria-controls");
    input.removeAttribute("aria-activedescendant");
  }

  function announce(line) {
    clearTimeout(timer);
    said.textContent = "";
    if (line) timer = setTimeout(() => (said.textContent = line), 500);
  }

  function dismiss() {
    wanted = false;
    hide();
    announce("");
  }

  function drop() {
    hide();
    panel?.remove();
    panel = null;
    announce("");
  }

  function draw() {
    const next = content();
    if (!next) return drop();
    if (!panel) {
      panel = el("div", "s-pan");
      panel.id = "blog-s-pan";
      panel.setAttribute("role", "listbox");
      panel.setAttribute("aria-label", "Suggestions");
      panel.addEventListener("click", (e) => {
        if (e.target.closest("a") && !(e.metaKey || e.ctrlKey || e.shiftKey)) dismiss();
      });
      panel.hidden = true;
      root.append(panel);
    }
    panel.replaceChildren(...next.nodes);
    panel.classList.toggle("has-go", panel.querySelector("ul + .s-go") !== null); // room for the sticky row
    panel.scrollTop = 0;
    active = next.first;
    if (!wanted) return hide();
    show();
    announce(next.line);
  }

  function reopen() {
    if (!panel || !input.value) return;
    wanted = true;
    show();
  }

  input.addEventListener("input", () => {
    typed = true;
    wanted = true;
    field.classList.toggle("typed", input.value !== "");
    if (!failed) fetchData();
    draw();
  });
  input.addEventListener("focus", () => {
    failed = false;
    fetchData();
    reopen();
  });
  input.addEventListener("click", reopen);
  input.addEventListener("keydown", (e) => {
    if (e.isComposing) return;
    const list = options();
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      if (!list.length) {
        if (panel && !isOpen()) {
          e.preventDefault();
          reopen();
        }
        return;
      }
      e.preventDefault();
      const step = e.key === "ArrowDown" ? 1 : -1;
      const from = active < 0 && step < 0 ? 0 : active;
      select((from + step + list.length) % list.length, true);
    } else if (e.key === "Enter") {
      e.preventDefault();
      list[active]?.click();
    } else if (e.key === "Escape") {
      e.preventDefault();
      if (isOpen()) return dismiss();
      input.value = "";
      field.classList.remove("typed");
      drop();
    } else if (e.key === "Tab") {
      dismiss();
    }
  });
  document.addEventListener("click", (e) => {
    if (!root.contains(e.target)) dismiss();
  });
  window.addEventListener("resize", fit);
  window.addEventListener("scroll", fit, { passive: true });
  window.visualViewport?.addEventListener("resize", fit);
  window.visualViewport?.addEventListener("scroll", fit);

  root.hidden = false;
}
