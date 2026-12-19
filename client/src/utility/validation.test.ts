import { describe, expect, it } from "vitest";
import { USERNAME_REGEX, validatePassword } from "./validation";

describe("client-side validation rules", () => {
  it("mirrors the API password rule", () => {
    expect(validatePassword("Str0ng!pass")).toBe(true);
    expect(validatePassword("short!")).toBe("errors.auth.passwordInvalid");
    expect(validatePassword("nospecialchars")).toBe(
      "errors.auth.passwordInvalid",
    );
  });

  it("rejects passwords longer than bcrypt's 72 bytes, counting multi-byte characters", () => {
    expect(validatePassword(`!${"a".repeat(71)}`)).toBe(true);
    expect(validatePassword(`!${"a".repeat(72)}`)).toBe(
      "errors.auth.passwordInvalid",
    );
    // 36 Cyrillic letters are 72 bytes in UTF-8, plus "!" is 73.
    expect(validatePassword(`!${"ж".repeat(36)}`)).toBe(
      "errors.auth.passwordInvalid",
    );
  });

  it("allows only safe username characters", () => {
    expect(USERNAME_REGEX.test("maria.ivanova_1")).toBe(true);
    expect(USERNAME_REGEX.test("ma")).toBe(false);
    expect(USERNAME_REGEX.test("maria ivanova")).toBe(false);
    expect(USERNAME_REGEX.test("$where")).toBe(false);
  });
});
