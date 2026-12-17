import { Types } from "mongoose";
import { env } from "../config/env.js";
import { ErrorKeys } from "../constants/errorKeys.js";
import { AccountStatus } from "../enums/account.enum.js";
import { AuditAction } from "../enums/audit.enum.js";
import {
  TransactionStatus,
  TransactionType,
} from "../enums/transaction.enum.js";
import type { ITransaction } from "../models/Transaction.js";
import accountRepository from "../repositories/accountRepository.js";
import transactionRepository from "../repositories/transactionRepository.js";
import type { UserContext } from "../types/userContext.js";
import {
  duplicateKeyField,
  isDuplicateKeyError,
  runInTransaction,
} from "../utils/db.js";
import {
  BadRequestError,
  ForbiddenError,
  NotFoundError,
  UnprocessableError,
} from "../utils/errors.js";
import type { Pagination } from "../validation/common.js";
import type {
  CreateTransferInput,
  TransactionListQuery,
} from "../validation/transaction.schemas.js";
import * as auditService from "./auditService.js";

export interface TransferResult {
  transaction: ITransaction;
  /** True when this was a retry of a request that had already succeeded. */
  replayed: boolean;
}

function isVisibleTo(tx: ITransaction, userId: string): boolean {
  return (
    tx.fromOwner?.toString() === userId ||
    tx.toOwner.toString() === userId ||
    tx.executedBy.toString() === userId
  );
}

export async function getTransactionForUser(
  id: string,
  userId: string,
): Promise<ITransaction> {
  const tx = await transactionRepository.findById(id);
  if (!tx || !isVisibleTo(tx, userId)) {
    throw new NotFoundError(
      "Transaction not found",
      ErrorKeys.transactions.notFound,
    );
  }
  return tx;
}

export async function listUserTransactions(
  userId: string,
  query: TransactionListQuery,
) {
  const page = { limit: query.limit, offset: query.offset };
  if (query.accountId) {
    const account = await accountRepository.findById(query.accountId);
    if (!account || account.owner.toString() !== userId) {
      throw new NotFoundError("Account not found", ErrorKeys.accounts.notFound);
    }
  }
  const result = await transactionRepository.listForUser(
    userId,
    page,
    query.accountId,
  );
  return { ...result, page };
}

/** A replayed request must describe the same transfer as the original. */
function assertSameRequest(
  existing: ITransaction,
  input: CreateTransferInput,
): void {
  const same =
    existing.fromAccountNumber === input.fromAccountNumber &&
    existing.toAccountNumber === input.toAccountNumber &&
    existing.amount === input.amountCents;
  if (!same) {
    throw new UnprocessableError(
      "Idempotency key was already used for a different transfer",
      ErrorKeys.transactions.idempotencyKeyReused,
    );
  }
}

/**
 * Moves money between two accounts. Everything happens in one MongoDB
 * transaction: either both balances change and the history entry is written,
 * or nothing changes at all.
 *
 * Large transfers (>= LARGE_TRANSFER_THRESHOLD_CENTS) debit the sender
 * immediately but only credit the recipient once an admin approves them.
 */
export async function transfer(
  user: UserContext,
  input: CreateTransferInput,
  idempotencyKey?: string,
): Promise<TransferResult> {
  const userId = new Types.ObjectId(user.id);

  if (idempotencyKey) {
    const existing = await transactionRepository.findByIdempotencyKey(
      userId,
      idempotencyKey,
    );
    if (existing) {
      assertSameRequest(existing, input);
      return { transaction: existing, replayed: true };
    }
  }

  try {
    const transaction = await runInTransaction(async (session) => {
      // Sequential on purpose: a transaction's session cannot run operations in parallel.
      const from = await accountRepository.findByAccountNumber(
        input.fromAccountNumber,
        session,
      );
      const to = await accountRepository.findByAccountNumber(
        input.toAccountNumber,
        session,
      );

      if (!from || !to) {
        throw new NotFoundError(
          "Account not found",
          ErrorKeys.transactions.accountNotFound,
        );
      }
      if (from.owner.toString() !== user.id) {
        throw new ForbiddenError(
          "You do not own the source account",
          ErrorKeys.transactions.forbidden,
        );
      }
      if (
        from.status !== AccountStatus.ACTIVE ||
        to.status !== AccountStatus.ACTIVE
      ) {
        throw new BadRequestError(
          "Account is not active",
          ErrorKeys.transactions.accountNotActive,
        );
      }
      if (
        from.currency !== to.currency ||
        (input.currency && input.currency !== from.currency)
      ) {
        throw new BadRequestError(
          "Currency conversion is not supported",
          ErrorKeys.transactions.currencyConversionImpossible,
        );
      }

      // Check-and-debit in a single atomic update: the guard that prevents
      // overdrafts even when many transfers run at the same time.
      const debited = await accountRepository.debitIfSufficient(
        from._id,
        input.amountCents,
        session,
      );
      if (!debited) {
        throw new BadRequestError(
          "Insufficient balance",
          ErrorKeys.transactions.insufficientBalance,
        );
      }

      const needsApproval =
        input.amountCents >= env().LARGE_TRANSFER_THRESHOLD_CENTS;
      if (!needsApproval) {
        const credited = await accountRepository.credit(
          to._id,
          input.amountCents,
          session,
          {
            requireActive: true,
          },
        );
        if (!credited) {
          throw new BadRequestError(
            "Account is not active",
            ErrorKeys.transactions.accountNotActive,
          );
        }
      }

      return transactionRepository.create(
        {
          type: TransactionType.TRANSFER,
          fromAccount: from._id,
          fromAccountNumber: from.accountNumber,
          fromOwner: from.owner,
          toAccount: to._id,
          toAccountNumber: to.accountNumber,
          toOwner: to.owner,
          title: input.title,
          ...(input.description ? { description: input.description } : {}),
          amount: input.amountCents,
          currency: from.currency,
          status: needsApproval
            ? TransactionStatus.PENDING
            : TransactionStatus.COMPLETED,
          transactionDate: new Date(),
          executedBy: userId,
          ...(idempotencyKey ? { idempotencyKey } : {}),
        },
        session,
      );
    });
    return { transaction, replayed: false };
  } catch (err) {
    // Two identical requests raced: the unique index let exactly one through.
    if (
      idempotencyKey &&
      isDuplicateKeyError(err) &&
      duplicateKeyField(err) === "idempotencyKey"
    ) {
      const existing = await transactionRepository.findByIdempotencyKey(
        userId,
        idempotencyKey,
      );
      if (existing) {
        assertSameRequest(existing, input);
        return { transaction: existing, replayed: true };
      }
    }
    throw err;
  }
}

// ---- Admin: approval of large transfers ------------------------------------

export async function listPendingTransfers(page: Pagination) {
  const result = await transactionRepository.listByStatus(
    TransactionStatus.PENDING,
    page,
  );
  return { ...result, page };
}

async function explainReviewFailure(
  id: string,
  reviewerId: string,
): Promise<never> {
  const tx = await transactionRepository.findById(id);
  if (!tx)
    throw new NotFoundError(
      "Transaction not found",
      ErrorKeys.transactions.notFound,
    );
  if (tx.executedBy.toString() === reviewerId) {
    throw new ForbiddenError(
      "You cannot review a transfer you made yourself",
      ErrorKeys.transactions.cannotReviewOwn,
    );
  }
  throw new BadRequestError(
    "Transaction is not pending",
    ErrorKeys.transactions.notPending,
  );
}

/** Four-eyes rule: a different person than the sender completes the transfer. */
export async function approveTransfer(
  actor: UserContext,
  id: string,
): Promise<ITransaction> {
  const reviewer = new Types.ObjectId(actor.id);
  const result = await runInTransaction(async (session) => {
    const tx = await transactionRepository.review(
      id,
      reviewer,
      TransactionStatus.COMPLETED,
      session,
    );
    if (!tx) return null;

    const credited = await accountRepository.credit(
      tx.toAccount,
      tx.amount,
      session,
      {
        requireActive: true,
      },
    );
    if (!credited) {
      // Rolls back the status change too. The admin should reject it instead.
      throw new BadRequestError(
        "Recipient account is not active",
        ErrorKeys.transactions.accountNotActive,
      );
    }
    await auditService.record(
      actor,
      AuditAction.TRANSFER_APPROVED,
      "transaction",
      tx._id,
      { amount: tx.amount, currency: tx.currency },
      session,
    );
    return tx;
  });
  return result ?? explainReviewFailure(id, actor.id);
}

/** Rejecting returns the reserved money to the sender. */
export async function rejectTransfer(
  actor: UserContext,
  id: string,
  reason: string,
): Promise<ITransaction> {
  const reviewer = new Types.ObjectId(actor.id);
  const result = await runInTransaction(async (session) => {
    const tx = await transactionRepository.review(
      id,
      reviewer,
      TransactionStatus.REJECTED,
      session,
      reason,
    );
    if (!tx) return null;
    if (!tx.fromAccount)
      throw new Error(`Pending transaction ${id} has no source account`);

    // Refund regardless of the sender account's status (it may have been frozen meanwhile).
    await accountRepository.credit(tx.fromAccount, tx.amount, session, {
      requireActive: false,
    });
    await auditService.record(
      actor,
      AuditAction.TRANSFER_REJECTED,
      "transaction",
      tx._id,
      { amount: tx.amount, currency: tx.currency, reason },
      session,
    );
    return tx;
  });
  return result ?? explainReviewFailure(id, actor.id);
}
