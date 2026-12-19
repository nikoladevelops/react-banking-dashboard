import { randomInt } from "node:crypto";

/**
 * Bulgarian IBAN layout (22 characters):
 *   BG kk BBBB SSSS TT AAAAAAAA
 *   kk = check digits, BBBB = bank code (BIC prefix), SSSS = branch,
 *   TT = account type, AAAAAAAA = account number.
 * The bank code is fictional, like the bank itself.
 */
export const BANK_CODE = "KSTR";
const BRANCH = "9661";

const IBAN_SHAPE = /^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/;

/** Removes spaces and upper-cases, so "bg80 bnbg 9661…" is accepted. */
export function normalizeIban(value: string): string {
  return value.replace(/\s+/g, "").toUpperCase();
}

/** ISO 13616 mod-97 of the rearranged IBAN, computed in chunks to avoid BigInt. */
function mod97(iban: string): number {
  const rearranged = iban.slice(4) + iban.slice(0, 4);
  let remainder = 0;
  for (const char of rearranged) {
    const code = char.charCodeAt(0);
    const digits = code >= 65 && code <= 90 ? String(code - 55) : char;
    for (const digit of digits) {
      remainder = (remainder * 10 + Number(digit)) % 97;
    }
  }
  return remainder;
}

export function isValidIban(value: string): boolean {
  const iban = normalizeIban(value);
  if (!IBAN_SHAPE.test(iban)) return false;
  if (iban.startsWith("BG") && iban.length !== 22) return false;
  return mod97(iban) === 1;
}

export function computeCheckDigits(countryCode: string, bban: string): string {
  const remainder = mod97(`${countryCode}00${bban}`);
  return String(98 - remainder).padStart(2, "0");
}

/** Generates a new, checksum-valid IBAN for this bank. */
export function generateIban(accountTypeCode = "10"): string {
  const accountNumber = String(randomInt(0, 100_000_000)).padStart(8, "0");
  const bban = `${BANK_CODE}${BRANCH}${accountTypeCode}${accountNumber}`;
  return `BG${computeCheckDigits("BG", bban)}${bban}`;
}

/** "BG80BNBG96611020345678" -> "BG80 BNBG 9661 1020 3456 78" */
export function formatIban(value: string): string {
  return normalizeIban(value)
    .replace(/(.{4})/g, "$1 ")
    .trim();
}
