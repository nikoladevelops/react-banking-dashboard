import { describe, expect, it } from "vitest";
import { formatIban, isValidIban, normalizeIban } from "./iban";

describe("IBAN helpers", () => {
  it("accepts valid IBANs regardless of spacing and case", () => {
    expect(isValidIban("GB82WEST12345698765432")).toBe(true);
    expect(isValidIban("gb82 west 1234 5698 7654 32")).toBe(true);
    expect(isValidIban("BG80BNBG96611020345678")).toBe(true);
  });

  it("rejects wrong check digits and malformed input", () => {
    expect(isValidIban("GB83WEST12345698765432")).toBe(false);
    expect(isValidIban("BG00KSTR00000000000000")).toBe(false);
    expect(isValidIban("not an iban")).toBe(false);
    expect(isValidIban("")).toBe(false);
  });

  it("normalizes and formats in groups of four", () => {
    expect(normalizeIban(" bg80 bnbg 9661 1020 3456 78 ")).toBe(
      "BG80BNBG96611020345678",
    );
    expect(formatIban("BG80BNBG96611020345678")).toBe(
      "BG80 BNBG 9661 1020 3456 78",
    );
  });
});
