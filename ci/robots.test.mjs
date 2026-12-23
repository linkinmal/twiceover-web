/**
 * robots.txt (stock-analyst-platform#4594): crawlers in general stay out of the crossings into the app, and the
 * robots that draw a link's preview card do not, or a shared link would show none.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const text = readFileSync(new URL("../public/robots.txt", import.meta.url), "utf8");

/** Each robot's own names for its link previews. A robot with a group of its own reads that group and no other. */
const PREVIEW = ["Twitterbot", "Discordbot", "Slackbot-LinkExpanding", "LinkedInBot", "facebookexternalhit", "TelegramBot", "redditbot", "WhatsApp"];

/** @returns {{ agents: string[], rules: string[] }[]} the user-agent groups, in order */
function groups() {
  const out = [];
  let open = false;
  for (const line of text.split("\n").map((l) => l.replace(/#.*/, "").trim()).filter(Boolean)) {
    const [field, ...rest] = line.split(":");
    const name = field.toLowerCase();
    const value = rest.join(":").trim();
    if (name === "sitemap") continue;
    if (name === "user-agent") {
      if (!open) out.push({ agents: [], rules: [] });
      out.at(-1).agents.push(value);
      open = true;
    } else {
      out.at(-1).rules.push(`${name}: ${value}`);
      open = false;
    }
  }
  return out;
}

describe("robots.txt", () => {
  it("keeps crawlers in general out of the crossings", () => {
    const [all] = groups().filter((g) => g.agents.includes("*"));
    expect.soft(all.rules).toContain("disallow: /go/");
    expect.soft(all.rules).toContain("content-signal: search=yes, ai-input=yes, ai-train=no");
  });

  it("lets the link-preview robots, and no other, read everything", () => {
    const named = groups().filter((g) => !g.agents.includes("*"));
    expect(named).toEqual([{ agents: PREVIEW, rules: ["allow: /"] }]);
  });
});
