import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { EMAIL_SIGNUP_URL } from "./email.mjs";
import { remarkEmailLink } from "./remark-email-link.mjs";

describe("the weekly email's link", () => {
  it("is the one sign-up address, with no campaign tags, in every post that carries it", () => {
    const dir = new URL("../content/blog/", import.meta.url);
    const links = readdirSync(dir)
      .filter((f) => f.endsWith(".md"))
      .flatMap((f) => [...readFileSync(new URL(f, dir), "utf8").matchAll(/https:\/\/[\w.-]*\bkit\.com[^\s)"]*/g)].map((m) => m[0]));
    expect(links.length).toBeGreaterThanOrEqual(3);
    expect(new Set(links)).toEqual(new Set([EMAIL_SIGNUP_URL]));
    expect(new URL(EMAIL_SIGNUP_URL).search).toBe("");
  });

  it("gets its rel in a post, and no other outside link does", () => {
    const link = (url) => ({ type: "link", url, children: [] });
    const tree = { type: "root", children: [{ type: "paragraph", children: [link(EMAIL_SIGNUP_URL), link("https://example.com/"), link(`${EMAIL_SIGNUP_URL}?x=1`)] }] };
    remarkEmailLink()(tree);
    const [ours, other, tagged] = tree.children[0].children;
    expect(ours.data.hProperties.rel).toBe("noopener noreferrer");
    expect(other.data).toBeUndefined();
    expect(tagged.data).toBeUndefined();
  });
});
