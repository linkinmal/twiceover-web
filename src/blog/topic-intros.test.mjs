import { describe, expect, it } from "vitest";
import { BANNED } from "../../ci/content-rules.mjs";
import { TOPIC_INTROS } from "./topic-intros.mjs";
import { TOPICS } from "./vocabulary.mjs";

const words = (paras) => paras.join(" ").split(/\s+/).length;

describe("topic intros", () => {
  it("has two paragraphs of real length for every topic and none for a value that does not exist", () => {
    expect.soft(Object.keys(TOPIC_INTROS).sort()).toEqual([...TOPICS].sort());
    for (const [topic, paras] of Object.entries(TOPIC_INTROS)) {
      expect.soft(paras.length, `${topic} paragraphs`).toBe(2);
      expect.soft(words(paras), `${topic} words`).toBeGreaterThanOrEqual(60);
      expect.soft(words(paras), `${topic} words`).toBeLessThanOrEqual(130);
    }
  });
  // The content gate scans only the topic pages that are built, so a topic with no post yet is checked here.
  it("passes the site's banned-term scan for every topic, built or not, and joins no clauses with a dash", () => {
    for (const [topic, paras] of Object.entries(TOPIC_INTROS)) {
      const text = paras.join(" ");
      expect.soft(text, `${topic} dash`).not.toMatch(/[—–]| - /);
      for (const re of BANNED) expect.soft(text.toLowerCase(), `${topic} ${re}`).not.toMatch(new RegExp(re.source));
    }
  });
});
