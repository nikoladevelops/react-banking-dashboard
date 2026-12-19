/** Largest amount the API accepts in one operation: 100,000,000.00. */
export const MAX_AMOUNT_CENTS = 10_000_000_000;

/** The decimal mark and digit-group separator of a language ("." and "," in English). */
function separatorsOf(language: string): { decimal: string; group: string } {
  let parts: Intl.NumberFormatPart[];
  try {
    parts = new Intl.NumberFormat(language).formatToParts(12_345.6);
  } catch {
    parts = new Intl.NumberFormat("en").formatToParts(12_345.6);
  }
  return {
    decimal: parts.find((part) => part.type === "decimal")?.value ?? ".",
    group: parts.find((part) => part.type === "group")?.value ?? ",",
  };
}

const escapeRegExp = (text: string) =>
  text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Splits `value` into whole and fractional digits, given which character
 * groups thousands (null: none) and which marks decimals. Thousands groups
 * must be well formed ("1,250,000", never "12,50,00" or "0,500").
 */
function readNumber(
  value: string,
  group: string | null,
  decimal: string,
): { whole: string; fraction: string } | null {
  const whole = group
    ? `[1-9]\\d{0,2}(?:${escapeRegExp(group)}\\d{3})*|0`
    : "\\d+";
  const match = new RegExp(
    `^(${whole})(?:${escapeRegExp(decimal)}(\\d{1,2}))?$`,
  ).exec(value);
  if (!match) return null;
  return {
    whole: group ? match[1]!.split(group).join("") : match[1]!,
    fraction: match[2] ?? "",
  };
}

/**
 * Parses what a person typed into cents, or returns null when it is not a
 * positive amount with at most two decimals.
 *
 * Money is never guessed. Separators that can mean only one thing work in
 * every language: "1250.50", "1250,50", "1 250,50", "1,250.50", "1.250,50".
 * A single separator followed by exactly three digits is the one ambiguous
 * case: "1,250" is 1250 in English, but in Bulgarian the comma is the decimal
 * mark. It is read as thousands only where `language` groups digits with that
 * character, and refused everywhere else, so nobody sends 1,250.00 meaning
 * 1.25. Works on the string, never on floats, so 0.1 + 0.2 issues cannot
 * creep in.
 */
export function parseAmount(input: string, language = "en"): number | null {
  // Spaces (also the no-break spaces of copied numbers) and apostrophes can
  // only group thousands.
  const value = input.trim().replace(/[\s\u00a0\u202f']/g, " ");
  if (!/^\d[\d ,.]*$/.test(value)) return null;

  const hasComma = value.includes(",");
  const hasDot = value.includes(".");
  let parsed: { whole: string; fraction: string } | null;
  if (value.includes(" ")) {
    // Spaces group, so a comma or a dot can only be the decimal mark.
    parsed =
      hasComma && hasDot ? null : readNumber(value, " ", hasComma ? "," : ".");
  } else if (hasComma && hasDot) {
    // Both: the one that comes last is the decimal mark.
    const decimal = value.lastIndexOf(",") > value.lastIndexOf(".") ? "," : ".";
    parsed = readNumber(value, decimal === "," ? "." : ",", decimal);
  } else if (hasComma || hasDot) {
    const mark = hasComma ? "," : ".";
    const [, ...rest] = value.split(mark);
    if (rest.length > 1) {
      // Used twice or more: only thousands can repeat ("1,250,000").
      parsed = readNumber(value, mark, mark === "," ? "." : ",");
    } else if (rest[0]!.length === 3) {
      parsed =
        mark === separatorsOf(language).group
          ? readNumber(value, mark, mark === "," ? "." : ",")
          : null;
    } else {
      parsed = readNumber(value, null, mark);
    }
  } else {
    parsed = readNumber(value, null, ".");
  }
  if (!parsed) return null;

  const cents =
    Number(parsed.whole) * 100 + Number(parsed.fraction.padEnd(2, "0"));
  if (!Number.isSafeInteger(cents) || cents <= 0 || cents > MAX_AMOUNT_CENTS) {
    return null;
  }
  return cents;
}

/** "0.00" or "0,00": an amount field's placeholder in the language's own notation. */
export function amountPlaceholder(language: string): string {
  return new Intl.NumberFormat(language, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(0);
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
