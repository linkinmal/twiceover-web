// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { mapSectionHtml, playHtml } from "../_kit/branching-step.mjs";
import { TREE } from "./assignment.mjs";
import { init } from "./client.mjs";

// The page as ChoosePath.astro prints it, in the kit's order.
const served = () => {
  document.body.innerHTML = `<div data-br-root>${playHtml(TREE)}<section class="blk teach" data-br-lesson>lesson</section>${mapSectionHtml(TREE)}<section class="blk" data-br-how>how</section></div>`;
  return document.querySelector("[data-br-root]");
};
const click = (sel) => document.querySelector(sel).click();

describe("the block script", () => {
  it("opens on step 1 and holds the lesson and map until an ending", () => {
    const root = served();
    init(root);
    expect.soft(root.querySelector("[data-br-play]").hidden).toBe(false);
    expect.soft(root.querySelector("[data-br-how]").hidden).toBe(true);
    expect.soft(root.querySelector("[data-br-lesson]").hidden).toBe(true);
    expect.soft(root.querySelector("[data-br-left]").textContent).toBe("Step 1");
    expect.soft(root.querySelector("[data-br-right]").textContent).toBe("Endings reached: 0 of 4");
  });

  it("plays to the call ending, then back and to every ending, counting each once", () => {
    const root = served();
    init(root);
    click('[data-br-pick="0"]');
    expect.soft(root.querySelector("[data-br-left]").textContent).toBe("Step 2");
    expect.soft(document.activeElement?.id).toBe("br-q");
    click('[data-br-pick="2"]');
    expect.soft(root.querySelector("[data-br-left]").textContent).toBe("This path ended");
    expect.soft(root.querySelector(".br-score .pos")?.textContent).toBe("+$380");
    expect.soft(root.querySelector("[data-br-lesson]").hidden).toBe(false);
    expect.soft(root.querySelector("[data-br-trail]").textContent).toBe("Leave it openWrite a call on them");
    click("[data-br-back]");
    click('[data-br-pick="0"]');
    click("[data-br-back]");
    click('[data-br-pick="1"]');
    click("[data-br-again]");
    click('[data-br-pick="1"]');
    click("[data-br-again]");
    click('[data-br-pick="1"]');
    expect.soft(root.querySelector("[data-br-right]").textContent).toBe("Endings reached: 4 of 4");
    expect.soft(root.querySelectorAll(".br-got")).toHaveLength(4);
  });
});
