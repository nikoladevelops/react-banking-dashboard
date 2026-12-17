import { describe, expect, it } from "vitest";
import {
  MAX_AMOUNT_CENTS,
  centsToDecimal,
  formatMoney,
  parseAmount,
} from "./money";

describe("parseAmount", () => {
  it.each([
    ["12", 1200],
    ["12.5", 1250],
    ["12.50", 1250],
    ["0.01", 1],
    ["12,50", 1250],
    ["1 250,50", 125_050],
    ["1,250.50", 125_050],
    ["1.250,50", 125_050],
    ["1,250", 125_000],
    ["  7.10  ", 710],
  ])("parses %j as %i cents", (input, cents) => {
    expect(parseAmount(input)).toBe(cents);
  });

  it.each(["", "0", "0.00", "-5", "1.234", "abc", "1e3", "12.", ".5", "1,2,3"])(
    "rejects %j",
    (input) => {
      expect(parseAmount(input)).toBeNull();
    },
  );

  it("avoids floating point errors", () => {
    expect(parseAmount("0.29")).toBe(29);
    expect(parseAmount("1.15")).toBe(115);
  });

  it("refuses amounts above the API maximum", () => {
    expect(parseAmount(centsToDecimal(MAX_AMOUNT_CENTS))).toBe(
      MAX_AMOUNT_CENTS,
    );
    expect(parseAmount("100000000.01")).toBeNull();
  });
});

describe("centsToDecimal", () => {
  it("renders the plain decimal string the API expects", () => {
    expect(centsToDecimal(125_050)).toBe("1250.50");
    expect(centsToDecimal(5)).toBe("0.05");
    expect(centsToDecimal(-1999)).toBe("-19.99");
  });
});

describe("formatMoney", () => {
  it("formats cents with the currency for a locale", () => {
    expect(formatMoney(125_050, "EUR", "en")).toBe("€1,250.50");
    expect(formatMoney(125_050, "USD", "en")).toBe("$1,250.50");
  });

  it("can show an explicit sign", () => {
    expect(formatMoney(-500, "EUR", "en", { signed: true })).toBe("-€5.00");
    expect(formatMoney(500, "EUR", "en", { signed: true })).toBe("+€5.00");
  });
});
