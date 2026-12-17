import { z } from "zod";
import { ErrorKeys } from "../constants/errorKeys.js";
import { AccountStatus, AccountType } from "../enums/account.enum.js";
import { OPENABLE_CURRENCIES } from "../enums/currency.enum.js";
import { moneyAmount, paginationQuery } from "./common.js";

const K = ErrorKeys.accounts;

const accountName = z
  .string({ error: K.nameRequired })
  .trim()
  .min(1, K.nameRequired)
  .max(50, K.nameRequired);

/** Note: no balance. New accounts always start at zero. */
export const createAccountSchema = z.strictObject({
  name: accountName,
  type: z.enum(AccountType, { error: K.typeInvalid }),
  currency: z.enum(OPENABLE_CURRENCIES, { error: K.currencyInvalid }),
});

export type CreateAccountInput = z.infer<typeof createAccountSchema>;

/** Owners can only rename. Status is managed by admins, balance by transfers. */
export const updateAccountSchema = z.strictObject({ name: accountName });

export type UpdateAccountInput = z.infer<typeof updateAccountSchema>;

export const accountListQuery = paginationQuery.extend({
  includeClosed: z
    .enum(["true", "false"])
    .transform((value) => value === "true")
    .default(false),
});

export const adminAccountStatusSchema = z.strictObject({
  status: z.enum([AccountStatus.ACTIVE, AccountStatus.FROZEN], {
    error: K.statusInvalid,
  }),
});

export const depositSchema = z
  .strictObject({
    amount: moneyAmount(ErrorKeys.transactions.amountInvalid),
    title: z
      .string()
      .trim()
      .min(1, ErrorKeys.transactions.titleRequired)
      .max(100, ErrorKeys.transactions.titleRequired)
      .default("Cash deposit"),
  })
  .transform(({ amount, ...rest }) => ({ ...rest, amountCents: amount }));

export type DepositInput = z.infer<typeof depositSchema>;
