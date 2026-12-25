import { describe, expect, it } from "vitest";
import { carriesItsStyles, withStylesInPage } from "./styles-in-page.mjs";

const link = (name) => `<link rel="stylesheet" href="/_astro/${name}.AbCd_-12.css">`;
const sheets = { "/_astro/site.AbCd_-12.css": ".a{color:red}.b::before{content:\"$&\"}", "/_astro/page.AbCd_-12.css": ".a{color:blue}" };
const read = (href) => sheets[href];

describe("a page that carries its own styles", () => {
  it("holds each sheet's text where its link stood, in the same order, and keeps the file for print alone", () => {
    const out = withStylesInPage(`<head>${link("site")}${link("page")}</head>`, read);
    expect(out).toBe(
      `<head><style data-sheet="/_astro/site.AbCd_-12.css">.a{color:red}.b::before{content:"$&"}</style><link rel="stylesheet" href="/_astro/site.AbCd_-12.css" media="print">` +
        `<style data-sheet="/_astro/page.AbCd_-12.css">.a{color:blue}</style><link rel="stylesheet" href="/_astro/page.AbCd_-12.css" media="print"></head>`,
    );
    expect(carriesItsStyles(out)).toBe(true);
  });

  it("refuses a sheet that would break out of the page or point somewhere else from inside it", () => {
    for (const css of ['.a::after{content:"</style><script>"}', "@import '/x.css';", ".a{background:url(../x.png)}", '.a{background:url("x.png")}']) {
      expect.soft(() => withStylesInPage(link("site"), () => css), css).toThrow();
    }
    for (const css of [".a{src:url(/fonts/a.woff2)}", '.a{background:url("/x.png")}', ".a{background:url(data:image/png;base64,AA)}", ".a{fill:url(#g)}"]) {
      expect.soft(() => withStylesInPage(link("site"), () => css), css).not.toThrow();
    }
  });

  it("does not call a page whole while it waits for a stylesheet, in any form of the link", () => {
    const own = "<style data-sheet=\"/_astro/a.css\">.a{}</style>";
    expect.soft(carriesItsStyles(own)).toBe(true);
    expect.soft(carriesItsStyles("<p>no styles</p>")).toBe(false);
    for (const l of [link("site"), "<link rel=stylesheet href=/a.css>", `<link href="/a.css" rel="stylesheet">`, `<link href="/a.css" rel="stylesheet" media="screen">`]) {
      expect.soft(carriesItsStyles(own + l), l).toBe(false);
    }
  });
});
