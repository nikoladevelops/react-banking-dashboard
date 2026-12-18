import { Types, type ClientSession } from "mongoose";
import { env } from "../config/env.js";
import { logger } from "../config/logger.js";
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
import { runInTransaction } from "../utils/db.js";
import {
  BadRequestError,
  ForbiddenError,
  NotFoundError,
} from "../utils/errors.js";
import type { Pagination } from "../validation/common.js";
import type {
  CreateTransferInput,
  TransactionListQuery,
} from "../validation/transaction.schemas.js";
import * as auditService from "./auditService.js";
import { assertCredited } from "./credits.js";
import { runOnce, type MoneyMovementResult } from "./idempotency.js";

export type TransferResult = MoneyMovementResult;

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
function isSameTransfer(
  existing: ITransaction,
  input: CreateTransferInput,
): boolean {
  return (
    existing.type === TransactionType.TRANSFER &&
    existing.fromAccountNumber === input.fromAccountNumber &&
    existing.toAccountNumber === input.toAccountNumber &&
    existing.amount === input.amountCents
  );
}

/**
 * Moves money between two accounts. Everything happens in one MongoDB
 * transaction: either both balances change and the history entry is written,
 * or nothing changes at all.
 *
 * Large transfers (>= LARGE_TRANSFER_THRESHOLD_CENTS) debit the sender
 * immediately ("hold") but only credit the recipient once an admin approves.
 * Both accounts count the transfer in `pendingTransfers` meanwhile, which
 * keeps either of them from being closed while it is in flight.
 */
export async function transfer(
  user: UserContext,
  input: CreateTransferInput,
  idempotencyKey?: string,
): Promise<TransferResult> {
  const userId = new Types.ObjectId(user.id);

  return runOnce(
    userId,
    idempotencyKey,
    (existing) => isSameTransfer(existing, input),
    async (session) => {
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

      const needsApproval =
        input.amountCents >= env().LARGE_TRANSFER_THRESHOLD_CENTS;

      // The checks above read a snapshot; these conditional updates re-check
      // against the live documents, and any concurrent change to the same
      // account makes MongoDB abort and retry this whole function.
      const debited = await accountRepository.debitIfSufficient(
        from._id,
        input.amountCents,
        session,
        { holdForApproval: needsApproval },
      );
      if (!debited) {
        throw new BadRequestError(
          "Insufficient balance",
          ErrorKeys.transactions.insufficientBalance,
        );
      }

      if (needsApproval) {
        // Writes the recipient too, so closing it now conflicts with this transfer.
        const reserved = await accountRepository.reserveIncoming(
          to._id,
          session,
        );
        if (!reserved) {
          throw new BadRequestError(
            "Account is not active",
            ErrorKeys.transactions.accountNotActive,
          );
        }
      } else {
        assertCredited(
          await accountRepository.credit(to._id, input.amountCents, session),
          ErrorKeys.transactions.accountNotActive,
        );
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
    },
  );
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
  const involved = [tx.executedBy, tx.fromOwner, tx.toOwner].some(
    (id) => id?.toString() === reviewerId,
  );
  if (involved) {
    throw new ForbiddenError(
      "You cannot review a transfer from or to your own accounts",
      ErrorKeys.transactions.cannotReviewOwn,
    );
  }
  throw new BadRequestError(
    "Transaction is not pending",
    ErrorKeys.transactions.notPending,
  );
}

/** Both accounts stop counting a transfer as pending once it is reviewed. */
async function releaseHolds(
  tx: ITransaction,
  session: ClientSession,
): Promise<void> {
  for (const account of [tx.fromAccount, tx.toAccount]) {
    if (
      account &&
      !(await accountRepository.releasePending(account, session))
    ) {
      // Only possible for transfers created before the counter existed (the
      // migration backfills it); reconciliation reports any drift.
      logger.warn(
        { transactionId: tx._id.toString(), accountId: account.toString() },
        "Pending transfer counter was already zero",
      );
    }
  }
}

function sourceAccountOf(tx: ITransaction): Types.ObjectId {
  if (!tx.fromAccount) {
    throw new Error(`Pending transaction ${tx._id} has no source account`);
  }
  return tx.fromAccount;
}

/**
 * Four-eyes rule: someone other than the sender, and other than anyone whose
 * account the transfer touches, completes it.
 */
export async function approveTransfer(
  actor: UserContext,
  id: string,
): Promise<ITransaction> {
  const reviewer = new Types.ObjectId(actor.id);
  const result = await runInTransaction(async (session) => {
    // The status change is a conditional update: of two admins acting at the
    // same moment, one conflicts, is retried, and then finds nothing pending.
    const tx = await transactionRepository.review(
      id,
      reviewer,
      TransactionStatus.COMPLETED,
      session,
    );
    if (!tx) return null;
    sourceAccountOf(tx);

    // A refused credit rolls back the status change too: the admin can unfreeze
    // the recipient, or reject the transfer instead.
    assertCredited(
      await accountRepository.credit(tx.toAccount, tx.amount, session),
      ErrorKeys.transactions.accountNotActive,
    );
    await releaseHolds(tx, session);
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

/** Rejecting returns the held money to the sender. */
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

    // Frozen accounts take the refund. Closed ones cannot occur: an account
    // with a transfer in flight cannot be closed. If the refund is refused
    // anyway, the rejection rolls back and the money stays held, never lost.
    assertCredited(
      await accountRepository.credit(sourceAccountOf(tx), tx.amount, session, {
        allowFrozen: true,
      }),
      ErrorKeys.transactions.accountNotActive,
    );
    await releaseHolds(tx, session);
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
