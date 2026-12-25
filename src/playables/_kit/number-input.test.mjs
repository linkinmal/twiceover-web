import { describe, expect, it } from "vitest";
import { readNumber, showNumber } from "./number-input.mjs";

describe("number-input", () => {
  it("reads a plain number with a dot or a comma as the decimal mark", () => {
    expect(readNumber("105")).toBe(105);
    expect(readNumber("2.46")).toBe(2.46);
    expect(readNumber("2,46")).toBe(2.46);
    expect(readNumber("104,5")).toBe(104.5);
    expect(readNumber("1,25")).toBe(1.25);
    expect(readNumber(" .5 ")).toBe(0.5);
    expect(readNumber("7.")).toBe(7);
    expect(readNumber("0")).toBe(0);
    expect(readNumber("1.250"), "a dot is never a thousands separator").toBe(1.25);
  });
  it("reads commas between groups of three as thousands, the way a US reader types a price (#4368)", () => {
    expect.soft(readNumber("1,250")).toBe(1250);
    expect.soft(readNumber(" 1,250 ")).toBe(1250);
    expect.soft(readNumber("1,000.50")).toBe(1000.5);
    expect.soft(readNumber("1,250.")).toBe(1250);
    expect.soft(readNumber("12,345")).toBe(12345);
    expect.soft(readNumber("100,000")).toBe(100000);
    expect.soft(readNumber("1,234,567")).toBe(1234567);
  });
  it("refuses a comma and three digits that could be either, and separators in the wrong place", () => {
    for (const bad of ["0,125", "0,500", ",125", "1250,500", "1,25,000", "1,2,3", "1.000,50", "1,000,5", "1,,000"]) {
      expect.soft(readNumber(bad), JSON.stringify(bad)).toBeNaN();
    }
  });
  it("refuses everything else, so the box is marked invalid", () => {
    for (const bad of ["", " ", "abc", "-3", "+3", "-1,250", "$1,250", "1e3", "1 000", "1.2.3", "$5", "5%", "NaN", "Infinity", "0x10", "٣"]) {
      expect.soft(readNumber(bad), JSON.stringify(bad)).toBeNaN();
    }
  });
  it("shows whole numbers bare and the rest with two decimals", () => {
    expect(showNumber(105)).toBe("105");
    expect(showNumber(2.1)).toBe("2.10");
    expect(showNumber(2.46)).toBe("2.46");
    expect(showNumber(1250), "a box stays plain digits").toBe("1250");
  });
});
