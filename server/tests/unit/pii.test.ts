import { describe, expect, it } from "vitest";
import {
  blindIndex,
  decryptPii,
  encryptPii,
  lastDigits,
  maskPii,
} from "../../src/utils/pii.js";

describe("PII encryption", () => {
  it("round-trips and never stores the plain text", () => {
    const encrypted = encryptPii("8001010000");
    expect(encrypted).toMatch(/^v1:/);
    expect(encrypted).not.toContain("8001010000");
    expect(decryptPii(encrypted)).toBe("8001010000");
  });

  it("uses a random IV, so equal inputs give different ciphertexts", () => {
    expect(encryptPii("8001010000")).not.toBe(encryptPii("8001010000"));
  });

  it("detects tampering (authenticated encryption)", () => {
    const encrypted = encryptPii("8001010000");
    const raw = Buffer.from(encrypted.slice(3), "base64");
    raw[raw.length - 1]! ^= 0xff;
    expect(() => decryptPii(`v1:${raw.toString("base64")}`)).toThrow();
  });

  it("rejects unknown payload versions", () => {
    expect(() => decryptPii("v0:abc")).toThrow("Unsupported");
  });
});

describe("blindIndex", () => {
  it("is deterministic, so it can back a unique index and exact search", () => {
    expect(blindIndex("8001010000")).toBe(blindIndex(" 8001010000 "));
    expect(blindIndex("ab12345")).toBe(blindIndex("AB12345"));
  });

  it("differs between values and does not contain the input", () => {
    const hash = blindIndex("8001010000");
    expect(hash).not.toBe(blindIndex("8001010001"));
    expect(hash).toMatch(/^[a-f0-9]{64}$/);
  });
});

describe("masking", () => {
  it("keeps only the last digits", () => {
    expect(lastDigits("8001011234")).toBe("1234");
    expect(maskPii("1234", 10)).toBe("••••••1234");
    expect(maskPii(undefined)).toBe("");
  });
});
