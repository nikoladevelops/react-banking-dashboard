/** Largest amount the API accepts in one operation: 100,000,000.00. */
export const MAX_AMOUNT_CENTS = 10_000_000_000;

/**
 * Parses what a person typed ("1 250,50", "1250.5", "1,250.50") into cents.
 * Returns null for anything that is not a positive amount with at most two
 * decimals. Works on the string, never on floats, so 0.1 + 0.2 issues
 * cannot creep in.
 */
export function parseAmount(input: string): number | null {
  let value = input.trim().replace(/[\s']/g, "");
  if (!value) return null;

  // Both separators: the last one is the decimal point ("1,250.50", "1.250,50").
  if (value.includes(",") && value.includes(".")) {
    value =
      value.lastIndexOf(",") > value.lastIndexOf(".")
        ? value.replace(/\./g, "").replace(",", ".")
        : value.replace(/,/g, "");
  } else if (/^\d+,\d{1,2}$/.test(value)) {
    value = value.replace(",", ".");
  } else if (/^\d{1,3}(,\d{3})+$/.test(value)) {
    value = value.replace(/,/g, "");
  }

  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(value);
  if (!match) return null;
  const [, whole = "", fraction = ""] = match;
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  if (!Number.isSafeInteger(cents) || cents <= 0 || cents > MAX_AMOUNT_CENTS) {
    return null;
  }
  return cents;
}

/** Cents back to the plain decimal string the API expects: 125050 -> "1250.50". */
export function centsToDecimal(cents: number): string {
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(cents);
  return `${sign}${Math.trunc(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}

export function formatMoney(
  cents: number,
  currency: string,
  locale?: string,
  options: { signed?: boolean } = {},
): string {
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
    signDisplay: options.signed ? "exceptZero" : "auto",
  }).format(cents / 100);
}
