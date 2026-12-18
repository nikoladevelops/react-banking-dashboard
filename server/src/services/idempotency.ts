import type { ClientSession, Types } from "mongoose";
import { ErrorKeys } from "../constants/errorKeys.js";
import type { ITransaction } from "../models/Transaction.js";
import transactionRepository from "../repositories/transactionRepository.js";
import {
  duplicateKeyField,
  isDuplicateKeyError,
  runInTransaction,
} from "../utils/db.js";
import { UnprocessableError } from "../utils/errors.js";

export interface MoneyMovementResult {
  transaction: ITransaction;
  /** True when this was a retry of a request that had already succeeded. */
  replayed: boolean;
}

/**
 * Runs a money movement in a transaction, at most once per (user,
 * Idempotency-Key). `work` must store the key on the transaction it creates.
 *
 * The lookup happens inside the same transaction as the movement. When two
 * copies of one request race, the loser's writes conflict with the winner's,
 * MongoDB aborts it, and the driver retries it after the winner has committed:
 * the retry then finds the winner's transaction here and returns it, instead
 * of running the debit again (which would fail with "insufficient balance"
 * for a transfer that actually went through, or succeed and pay twice). The
 * unique index on (executedBy, idempotencyKey) is the last line of defence.
 */
export async function runOnce(
  executedBy: Types.ObjectId,
  idempotencyKey: string | undefined,
  isSameRequest: (existing: ITransaction) => boolean,
  work: (session: ClientSession) => Promise<ITransaction>,
): Promise<MoneyMovementResult> {
  const replay = (existing: ITransaction): MoneyMovementResult => {
    if (!isSameRequest(existing)) {
      throw new UnprocessableError(
        "Idempotency key was already used for a different request",
        ErrorKeys.transactions.idempotencyKeyReused,
      );
    }
    return { transaction: existing, replayed: true };
  };

  try {
    return await runInTransaction(async (session) => {
      if (idempotencyKey) {
        const existing = await transactionRepository.findByIdempotencyKey(
          executedBy,
          idempotencyKey,
          session,
        );
        if (existing) return replay(existing);
      }
      return { transaction: await work(session), replayed: false };
    });
  } catch (err) {
    if (
      idempotencyKey &&
      isDuplicateKeyError(err) &&
      duplicateKeyField(err) === "idempotencyKey"
    ) {
      const existing = await transactionRepository.findByIdempotencyKey(
        executedBy,
        idempotencyKey,
      );
      if (existing) return replay(existing);
    }
    throw err;
  }
}
