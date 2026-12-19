import { describe, expect, it } from "vitest";
import {
  MAX_AMOUNT_CENTS,
  amountPlaceholder,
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
    ["0,50", 50],
    ["12,50", 1250],
    ["1250,5", 125_050],
    ["1 250,50", 125_050],
    ["1 250.50", 125_050],
    ["1\u00a0250,50", 125_050],
    ["1'250.50", 125_050],
    ["1,250.50", 125_050],
    ["1.250,50", 125_050],
    ["1,250,000", 125_000_000],
    ["1.250.000", 125_000_000],
    ["  7.10  ", 710],
  ])("reads %j as %i cents in every language", (input, cents) => {
    expect(parseAmount(input, "en")).toBe(cents);
    expect(parseAmount(input, "bg")).toBe(cents);
  });

  it("reads one separator before three digits the way the language writes numbers", () => {
    expect(parseAmount("1,250", "en")).toBe(125_000);
    // Bulgarian writes decimals with a comma: "1,250" might mean 1.25, so it
    // is refused rather than sent as 1,250.00.
    expect(parseAmount("1,250", "bg")).toBeNull();
    // A dot is the decimal mark in English, so three decimals are refused.
    expect(parseAmount("1.250", "en")).toBeNull();
    expect(parseAmount("1.250", "bg")).toBeNull();
  });

  it("falls back to English rules for a language Intl does not know", () => {
    expect(parseAmount("1,250", "not a language")).toBe(125_000);
  });

  it.each([
    "",
    "0",
    "0.00",
    "-5",
    "+5",
    "abc",
    "1e3",
    "12.",
    ".5",
    "€12",
    "1,2,3",
    "12,50,00",
    "0,500",
    "12 50",
    "1 2 3",
    "1.250,500",
    "1,000.505",
    "1 250.500,50",
  ])("rejects %j", (input) => {
    expect(parseAmount(input, "en")).toBeNull();
    expect(parseAmount(input, "bg")).toBeNull();
  });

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

describe("amountPlaceholder", () => {
  it("shows zero with the language's decimal mark", () => {
    expect(amountPlaceholder("en")).toBe("0.00");
    expect(amountPlaceholder("bg")).toBe("0,00");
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
