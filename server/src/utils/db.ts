import mongoose, {
  type ClientSession,
  type mongo as MongoTypes,
} from "mongoose";
import { ErrorKeys } from "../constants/errorKeys.js";
import { ServiceUnavailableError } from "./errors.js";

/**
 * Every transaction reads one consistent, majority-committed snapshot and
 * commits with majority write concern: once a transfer is acknowledged it
 * survives the loss of the primary.
 */
const TRANSACTION_OPTIONS: MongoTypes.TransactionOptions = {
  readConcern: { level: "snapshot" },
  writeConcern: { w: "majority" },
  readPreference: "primary",
};

/**
 * Two transactions that write the same document conflict: MongoDB aborts one
 * of them and the driver retries it with a growing, jittered backoff. If an
 * account is so contended that a request keeps losing for this long, it gives
 * up with a 503 (nothing was written, so the client can simply retry) instead
 * of the driver's default of retrying for two minutes.
 */
export const TRANSACTION_RETRY_BUDGET_MS = 10_000;

/** Counters for tests, the load simulation and logs. */
export const transactionStats = { committed: 0, retried: 0, gaveUp: 0 };

/**
 * Runs `work` inside a MongoDB multi-document transaction: either everything
 * it writes is committed, or nothing is. `work` may run more than once (on
 * write conflicts), so it must not have side effects outside the session.
 */
export async function runInTransaction<T>(
  work: (session: ClientSession) => Promise<T>,
  {
    retryBudgetMs = TRANSACTION_RETRY_BUDGET_MS,
  }: { retryBudgetMs?: number } = {},
): Promise<T> {
  const session = await mongoose.startSession();
  const started = Date.now();
  let attempts = 0;
  try {
    let result!: T;
    await session.withTransaction(async () => {
      attempts += 1;
      if (attempts > 1) {
        transactionStats.retried += 1;
        if (Date.now() - started > retryBudgetMs) {
          transactionStats.gaveUp += 1;
          throw new ServiceUnavailableError(
            "Too many simultaneous operations on the same accounts",
            ErrorKeys.server.busy,
          );
        }
      }
      result = await work(session);
    }, TRANSACTION_OPTIONS);
    transactionStats.committed += 1;
    return result;
  } finally {
    await session.endSession();
  }
}

interface DuplicateKeyError {
  code: 11000;
  keyPattern?: Record<string, unknown>;
}

export function isDuplicateKeyError(err: unknown): err is DuplicateKeyError {
  return (
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    (err as { code: unknown }).code === 11000
  );
}

export function duplicateKeyField(err: DuplicateKeyError): string | undefined {
  return err.keyPattern ? Object.keys(err.keyPattern).at(-1) : undefined;
}

/** A write the database refused because it would break a collection's validator. */
export function isDocumentValidationError(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    (err as { code: unknown }).code === 121
  );
}

/** True for errors MongoDB labels as safe to retry (write conflicts, elections). */
export function isTransientTransactionError(err: unknown): boolean {
  return (
    err instanceof mongoose.mongo.MongoError &&
    err.hasErrorLabel(mongoose.mongo.MongoErrorLabel.TransientTransactionError)
  );
}

export function isValidObjectId(id: string): boolean {
  return /^[a-f\d]{24}$/i.test(id);
}
