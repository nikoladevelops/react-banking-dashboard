import { describe, expect, it } from "vitest";
import {
  BANK_CODE,
  computeCheckDigits,
  formatIban,
  generateIban,
  isValidIban,
  normalizeIban,
} from "../../src/utils/iban.js";

describe("isValidIban", () => {
  it.each([
    "BG80BNBG96611020345678", // example from the ECBS IBAN registry
    "bg80 bnbg 9661 1020 3456 78",
    "DE89370400440532013000",
    "GB82WEST12345698765432",
  ])("accepts %s", (iban) => {
    expect(isValidIban(iban)).toBe(true);
  });

  it.each([
    ["BG81BNBG96611020345678", "wrong check digits"],
    ["BG80BNBG96611020345679", "one digit changed"],
    ["BG80BNBG9661102034567", "Bulgarian IBAN with 21 characters"],
    ["BG1234567890ABCDEF", "legacy v1 account number"],
    ["", "empty"],
    ["NOT AN IBAN", "garbage"],
  ])("rejects %s (%s)", (iban) => {
    expect(isValidIban(iban)).toBe(false);
  });
});

describe("generateIban", () => {
  it("generates valid Bulgarian IBANs with this bank's code", () => {
    for (let i = 0; i < 200; i++) {
      const iban = generateIban();
      expect(iban).toMatch(/^BG\d{2}[A-Z]{4}\d{14}$/);
      expect(iban.slice(4, 8)).toBe(BANK_CODE);
      expect(isValidIban(iban)).toBe(true);
    }
  });

  it("computes the registry example's check digits", () => {
    expect(computeCheckDigits("BG", "BNBG96611020345678")).toBe("80");
  });
});

describe("formatting", () => {
  it("normalizes and groups in fours", () => {
    expect(normalizeIban(" bg80 bnbg 9661 1020 3456 78 ")).toBe(
      "BG80BNBG96611020345678",
    );
    expect(formatIban("BG80BNBG96611020345678")).toBe(
      "BG80 BNBG 9661 1020 3456 78",
    );
  });
});
