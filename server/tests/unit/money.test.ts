import { describe, expect, it } from "vitest";
import {
  formatCents,
  MAX_AMOUNT_CENTS,
  toCents,
} from "../../src/utils/money.js";

describe("toCents", () => {
  it.each([
    [150.75, 15075],
    [0.01, 1],
    [0.29, 29], // 0.29 * 100 = 28.999999999999996 in floating point
    [1.1, 110],
    [19.99, 1999],
    [100, 10000],
  ])("converts the number %s to %s cents", (input, expected) => {
    expect(toCents(input)).toBe(expected);
  });

  it.each([
    ["150.75", 15075],
    ["0.5", 50],
    ["  12 ", 1200],
    ["1000000", 100000000],
  ])("converts the string %j to %s cents", (input, expected) => {
    expect(toCents(input)).toBe(expected);
  });

  it.each([
    [0, "zero"],
    [-5, "negative"],
    [1.005, "three decimals (looks like 100.4999… in floating point)"],
    [0.001, "below one cent"],
    [Number.NaN, "NaN"],
    [Number.POSITIVE_INFINITY, "Infinity"],
    ["1.234", "three decimals as a string"],
    ["1e3", "scientific notation"],
    ["-1", "negative string"],
    ["", "empty string"],
    ["12,50", "comma as decimal separator"],
    [null, "null"],
    [{ $gt: 0 }, "an object"],
  ] as [unknown, string][])("rejects %j (%s)", (input) => {
    expect(toCents(input)).toBeNull();
  });

  it("rejects amounts above the maximum", () => {
    expect(toCents(MAX_AMOUNT_CENTS / 100)).toBe(MAX_AMOUNT_CENTS);
    expect(toCents(MAX_AMOUNT_CENTS / 100 + 0.01)).toBeNull();
  });
});

describe("formatCents", () => {
  it.each([
    [15075, "150.75"],
    [5, "0.05"],
    [0, "0.00"],
    [-1999, "-19.99"],
  ])("formats %s as %s", (cents, expected) => {
    expect(formatCents(cents)).toBe(expected);
  });
});
