import { describe, expect, it } from "vitest";
import { filesOf, judge } from "./watch-deploy.mjs";

const OLD = '<link rel="stylesheet" href="/_astro/b.OLDOLD11.css"><script src="/js/x.js" defer></script><link rel="icon" href="/i.svg">';
const NEW = '<style data-sheet="/_astro/b.NEWNEW11.css">.a{}</style><link rel="stylesheet" href="/_astro/b.NEWNEW11.css" media="print"><script src="/js/x.js" defer></script>';
const ok = (etag = "1") => ({ status: 200, etag });
const gone = { status: 404, etag: null };

describe("the deploy watcher", () => {
  it("tells the files a page needs from the print sheet it shows without", () => {
    expect.soft(filesOf(OLD)).toEqual({ needs: ["/_astro/b.OLDOLD11.css", "/js/x.js"], print: [] });
    expect.soft(filesOf(NEW)).toEqual({ needs: ["/js/x.js"], print: ["/_astro/b.NEWNEW11.css"] });
  });

  it("counts a load without a file it needs, and apart from it one that only lacks its print sheet", () => {
    const releases = [filesOf(OLD), filesOf(NEW)];
    const loads = [
      { release: 0, answers: { "/_astro/b.OLDOLD11.css": ok(), "/js/x.js": ok() } },
      { release: 0, answers: { "/_astro/b.OLDOLD11.css": gone, "/js/x.js": ok() } },
      { release: 1, answers: { "/_astro/b.NEWNEW11.css": gone, "/js/x.js": ok() } },
      { release: 1, answers: { "/_astro/b.NEWNEW11.css": ok(), "/js/x.js": gone } },
      { release: 1, answers: {} },
    ];
    expect(judge(releases, loads)).toEqual({ loads: 5, broken: 3, old: 0, unharmed: 1 });
  });

  it("counts the newest page with a script an earlier release had under the same name", () => {
    const releases = [filesOf(OLD), filesOf(NEW)];
    const css = { "/_astro/b.NEWNEW11.css": ok() };
    const loads = [
      { release: 0, answers: { "/_astro/b.OLDOLD11.css": ok(), "/js/x.js": ok("old") } },
      { release: 1, answers: { ...css, "/js/x.js": ok("old") } },
      { release: 1, answers: { ...css, "/js/x.js": ok("new") } },
    ];
    expect(judge(releases, loads)).toEqual({ loads: 3, broken: 0, old: 1, unharmed: 0 });
  });
});
