import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { Fault, detailOf, saidOf } from "./fault.mjs";

const caught = (fn) => {
  try {
    return fn();
  } catch (e) {
    return e;
  }
};

describe("what is said about an error", () => {
  it("is a Fault's own message, and never its detail", () => {
    const e = new Fault("the analysis request answered 500", "SECRET");
    expect.soft(saidOf(e)).toBe("the analysis request answered 500");
    expect.soft(detailOf(e)).toBe("SECRET");
  });

  it("names any other by kind, code and place, though its message quotes what was read", () => {
    const parse = caught(() => JSON.parse("SECRET"));
    expect(parse.message, "Node quotes the text").toContain("SECRET");
    expect.soft(saidOf(parse)).toMatch(/^SyntaxError at fault\.test\.mjs:\d+$/);
    expect.soft(detailOf(parse)).toContain("SECRET");
    expect.soft(saidOf(caught(() => readFileSync("/nowhere/SECRET")))).toMatch(/^Error ENOENT at fault\.test\.mjs:\d+$/);
  });

  it.each([
    ["a message shaped like a stack", new Error("x\n    at SECRET.mjs:1:1")],
    ["a name of its own", Object.assign(new Error("x"), { name: "SECRET said so" })],
    ["a code of its own", Object.assign(new Error("x"), { code: "SECRET said so" })],
    ["text thrown bare", "SECRET"],
    ["nothing", undefined],
  ])("holds for %s", (_name, e) => {
    expect(saidOf(e)).not.toContain("SECRET");
    expect(saidOf(e)).not.toBe("");
  });
});
