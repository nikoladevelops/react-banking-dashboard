import { describe, expect, it } from "vitest";
import bg from "../../public/locales/bg/translation.json";
import en from "../../public/locales/en/translation.json";
// The server's list of error codes, as text: a new code without a
// translation fails here instead of showing a raw key to a customer.
import errorKeysSource from "../../../server/src/constants/errorKeys.ts?raw";

type Tree = { [key: string]: string | Tree };

function flatten(tree: Tree, prefix = ""): Record<string, string> {
  return Object.entries(tree).reduce<Record<string, string>>(
    (all, [key, value]) => {
      const path = prefix ? `${prefix}.${key}` : key;
      return typeof value === "string"
        ? { ...all, [path]: value }
        : { ...all, ...flatten(value, path) };
    },
    {},
  );
}

const english = flatten(en as Tree);
const bulgarian = flatten(bg as Tree);
const placeholders = (text: string) =>
  [...text.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort();

describe("translations", () => {
  it("English and Bulgarian have the same keys", () => {
    expect(Object.keys(bulgarian).sort()).toEqual(Object.keys(english).sort());
  });

  it("have no empty texts and the same placeholders in both languages", () => {
    for (const [key, text] of Object.entries(english)) {
      expect(text.trim(), key).not.toBe("");
      expect(bulgarian[key]?.trim(), key).not.toBe("");
      expect(placeholders(bulgarian[key] ?? ""), key).toEqual(
        placeholders(text),
      );
    }
  });

  it("cover every error code the API can send", () => {
    const codes = [
      ...errorKeysSource.matchAll(/:\s*"([a-zA-Z]+\.[a-zA-Z]+)"/g),
    ].map((m) => m[1]!);
    expect(codes.length).toBeGreaterThan(50);
    const missing = codes.filter(
      (code) => !english[`errors.${code}`] || !bulgarian[`errors.${code}`],
    );
    expect(missing).toEqual([]);
  });
});
