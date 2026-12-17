import { z } from "zod";
import { ErrorKeys, type ErrorKey } from "../constants/errorKeys.js";
import { toCents } from "../utils/money.js";

export const objectId = (errorKey: ErrorKey = ErrorKeys.validation.invalidId) =>
  z.string({ error: errorKey }).regex(/^[a-f\d]{24}$/i, { error: errorKey });

export const idParams = (errorKey?: ErrorKey) =>
  z.object({ id: objectId(errorKey) });

const pageError = { error: ErrorKeys.validation.invalidPagination };

export const paginationQuery = z.object({
  limit: z.coerce
    .number(pageError)
    .int(pageError)
    .min(1, pageError)
    .max(100, pageError)
    .default(20),
  offset: z.coerce
    .number(pageError)
    .int(pageError)
    .min(0, pageError)
    .max(1_000_000, pageError)
    .default(0),
});

export type Pagination = z.infer<typeof paginationQuery>;

/**
 * Accepts an amount in major units (number or decimal string) and outputs
 * integer cents. Rejects zero, negatives, more than two decimals and absurd values.
 */
export const moneyAmount = (errorKey: ErrorKey) =>
  z
    .union([z.number(), z.string()], { error: errorKey })
    .transform((value, ctx) => {
      const cents = toCents(value);
      if (cents === null) {
        ctx.addIssue({ code: "custom", message: errorKey });
        return z.NEVER;
      }
      return cents;
    });

/** Trimmed string that turns "" into undefined (for optional form fields). */
export const optionalTrimmed = (schema: z.ZodString) =>
  z
    .string()
    .trim()
    .optional()
    .transform((value) => (value ? value : undefined))
    .pipe(schema.optional());
