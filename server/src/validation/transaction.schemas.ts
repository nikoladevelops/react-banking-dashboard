import { z } from "zod";
import { ErrorKeys } from "../constants/errorKeys.js";
import { Currency } from "../enums/currency.enum.js";
import { isValidIban, normalizeIban } from "../utils/iban.js";
import { moneyAmount, objectId, paginationQuery } from "./common.js";

const K = ErrorKeys.transactions;

const iban = (
  requiredKey: typeof K.fromAccountRequired | typeof K.toAccountRequired,
) =>
  z
    .string({ error: requiredKey })
    .min(1, requiredKey)
    .max(42, K.invalidIban)
    .transform(normalizeIban)
    .refine(isValidIban, K.invalidIban);

export const createTransferSchema = z
  .strictObject({
    fromAccountNumber: iban(K.fromAccountRequired),
    toAccountNumber: iban(K.toAccountRequired),
    amount: moneyAmount(K.amountInvalid),
    /** Optional: if sent, it must match the accounts' currency. */
    currency: z
      .enum(Currency, { error: K.currencyConversionImpossible })
      .optional(),
    title: z
      .string({ error: K.titleRequired })
      .trim()
      .min(1, K.titleRequired)
      .max(100, K.titleRequired),
    description: z
      .string()
      .trim()
      .max(500, K.descriptionTooLong)
      .optional()
      .transform((value) => (value ? value : undefined)),
  })
  .refine((data) => data.fromAccountNumber !== data.toAccountNumber, {
    error: K.transferToSameAccountImpossible,
    path: ["toAccountNumber"],
  })
  .transform(({ amount, ...rest }) => ({ ...rest, amountCents: amount }));

export type CreateTransferInput = z.infer<typeof createTransferSchema>;

export const idempotencyKeySchema = z
  .string({ error: K.idempotencyKeyInvalid })
  .regex(/^[A-Za-z0-9_-]{8,100}$/, K.idempotencyKeyInvalid)
  .optional();

export const transactionListQuery = paginationQuery.extend({
  accountId: objectId(ErrorKeys.accounts.invalidId).optional(),
});

export type TransactionListQuery = z.infer<typeof transactionListQuery>;

export const rejectTransferSchema = z.strictObject({
  reason: z
    .string({ error: K.rejectionReasonInvalid })
    .trim()
    .min(3, K.rejectionReasonInvalid)
    .max(200, K.rejectionReasonInvalid),
});
