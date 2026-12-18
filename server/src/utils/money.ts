/**
 * Money is stored and moved as integer minor units ("cents") so that sums are
 * exact. Clients send major units (e.g. 150.75), which are converted here once.
 */

/** 100,000,000.00 in any currency: far above any real transfer in this app. */
export const MAX_AMOUNT_CENTS = 10_000_000_000;

/**
 * 1,000,000,000,000.00: no account may hold more. Far below 2^53 cents, so
 * balance arithmetic (in JavaScript and in MongoDB doubles) is always exact.
 */
export const MAX_BALANCE_CENTS = 100_000_000_000_000;

const DECIMAL_STRING = /^\d{1,15}(\.\d{1,2})?$/;

/**
 * Converts a major-unit amount (number or decimal string) to cents.
 * Returns null when the value is not a positive amount with at most two
 * decimals, or exceeds MAX_AMOUNT_CENTS.
 */
export function toCents(amount: unknown): number | null {
  let cents: number;

  if (typeof amount === "string") {
    const trimmed = amount.trim();
    if (!DECIMAL_STRING.test(trimmed)) return null;
    const [whole = "0", fraction = ""] = trimmed.split(".");
    cents = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  } else if (typeof amount === "number" && Number.isFinite(amount)) {
    const scaled = amount * 100;
    cents = Math.round(scaled);
    // Rejects 1.005 (= 100.49999…) while accepting 0.29 (= 28.999999…).
    if (Math.abs(scaled - cents) > 1e-6) return null;
  } else {
    return null;
  }

  if (!Number.isSafeInteger(cents) || cents <= 0 || cents > MAX_AMOUNT_CENTS) {
    return null;
  }
  return cents;
}

/** Formats cents as a plain decimal string ("1234.50"), for logs and scripts. */
export function formatCents(cents: number): string {
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(cents);
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}
