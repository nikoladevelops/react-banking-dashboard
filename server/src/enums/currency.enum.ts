export enum Currency {
  /** Bulgarian lev: replaced by the euro on 1 January 2026. Kept for legacy accounts. */
  BGN = "BGN",
  EUR = "EUR",
  USD = "USD",
  GBP = "GBP",
}

/** Currencies new accounts can be opened in. */
export const OPENABLE_CURRENCIES = [
  Currency.EUR,
  Currency.USD,
  Currency.GBP,
] as const;
