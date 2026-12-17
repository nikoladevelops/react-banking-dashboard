import { describe, expect, it } from "vitest";
import { escapeRegExp, prefixRegex } from "../../src/utils/regex.js";

describe("escapeRegExp", () => {
  it("escapes every metacharacter", () => {
    const nasty = ".*+?^${}()|[]\\";
    expect(new RegExp(escapeRegExp(nasty)).test(nasty)).toBe(true);
  });

  it("turns a catastrophic-backtracking pattern into a harmless literal", () => {
    const evil = "(a+)+$";
    const started = performance.now();
    expect(prefixRegex(evil).test("a".repeat(5000) + "!")).toBe(false);
    expect(performance.now() - started).toBeLessThan(50);
  });
});

describe("prefixRegex", () => {
  it("matches case-insensitively at the start only", () => {
    const re = prefixRegex("iva");
    expect(re.test("Ivan")).toBe(true);
    expect(re.test("Petar Ivanov")).toBe(false);
  });
});
