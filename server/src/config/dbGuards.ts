import mongoose from "mongoose";
import { AccountStatus } from "../enums/account.enum.js";
import { Currency } from "../enums/currency.enum.js";
import {
  TransactionStatus,
  TransactionType,
} from "../enums/transaction.enum.js";
import { MAX_BALANCE_CENTS } from "../utils/money.js";
import { logger } from "./logger.js";

const wholeCents = {
  bsonType: ["int", "long", "double"],
  multipleOf: 1,
} as const;

/**
 * The last line of defence: rules MongoDB itself enforces on every insert and
 * update, whatever performs it (a bug in a new code path, a script, someone in
 * the shell). A balance can never become negative or fractional, even if the
 * application's own checks were wrong.
 *
 * "moderate" validation: documents written by older versions of the app are
 * not re-checked until they are valid (the migration fixes them first).
 */
export const COLLECTION_VALIDATORS = {
  accounts: {
    $jsonSchema: {
      bsonType: "object",
      required: ["accountNumber", "owner", "currency", "balance", "status"],
      properties: {
        balance: { ...wholeCents, minimum: 0, maximum: MAX_BALANCE_CENTS },
        pendingTransfers: { ...wholeCents, minimum: 0 },
        currency: { enum: Object.values(Currency) },
        status: { enum: Object.values(AccountStatus) },
      },
    },
  },
  transactions: {
    $jsonSchema: {
      bsonType: "object",
      required: ["toAccount", "amount", "currency", "status"],
      properties: {
        amount: { ...wholeCents, minimum: 1, maximum: MAX_BALANCE_CENTS },
        currency: { enum: Object.values(Currency) },
        status: { enum: Object.values(TransactionStatus) },
        type: { enum: Object.values(TransactionType) },
      },
    },
  },
};

const UNAUTHORIZED = 13;
const NAMESPACE_EXISTS = 48;

function hasCode(err: unknown, code: number): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    (err as { code: unknown }).code === code
  );
}

/**
 * Installs (or updates) the validators. Needs the `collMod` privilege for
 * existing collections; without it the app still runs, with a warning, since
 * the application enforces the same rules itself.
 */
export async function applyCollectionValidators(): Promise<boolean> {
  const db = mongoose.connection.db;
  if (!db) throw new Error("applyCollectionValidators: not connected");

  for (const [name, validator] of Object.entries(COLLECTION_VALIDATORS)) {
    const options = {
      validator,
      validationLevel: "moderate",
      validationAction: "error",
    } as const;
    try {
      const exists =
        (await db.listCollections({ name }, { nameOnly: true }).toArray())
          .length > 0;
      if (!exists) {
        try {
          await db.createCollection(name, options);
          continue;
        } catch (err) {
          // Mongoose created it in the meantime: fall through to collMod.
          if (!hasCode(err, NAMESPACE_EXISTS)) throw err;
        }
      }
      await db.command({ collMod: name, ...options });
    } catch (err) {
      if (hasCode(err, UNAUTHORIZED)) {
        logger.warn(
          { collection: name },
          "Could not install database validators (needs the collMod privilege, e.g. the dbAdmin role); the API still enforces the same rules",
        );
        return false;
      }
      throw err;
    }
  }
  return true;
}
