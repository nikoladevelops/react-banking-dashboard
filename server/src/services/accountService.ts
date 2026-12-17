import { Types } from "mongoose";
import { env } from "../config/env.js";
import { ErrorKeys } from "../constants/errorKeys.js";
import { AccountStatus } from "../enums/account.enum.js";
import { AuditAction } from "../enums/audit.enum.js";
import {
  TransactionStatus,
  TransactionType,
} from "../enums/transaction.enum.js";
import type { IAccount } from "../models/Account.js";
import type { ITransaction } from "../models/Transaction.js";
import accountRepository from "../repositories/accountRepository.js";
import transactionRepository from "../repositories/transactionRepository.js";
import type { UserContext } from "../types/userContext.js";
import { runInTransaction } from "../utils/db.js";
import {
  BadRequestError,
  ConflictError,
  NotFoundError,
} from "../utils/errors.js";
import type { Pagination } from "../validation/common.js";
import type {
  CreateAccountInput,
  DepositInput,
  UpdateAccountInput,
} from "../validation/account.schemas.js";
import * as auditService from "./auditService.js";

/**
 * Accounts that exist but belong to someone else get the same 404 as accounts
 * that do not exist, so IDs cannot be probed.
 */
export async function getOwnedAccount(
  id: string,
  userId: string,
): Promise<IAccount> {
  const account = await accountRepository.findById(id);
  if (!account || account.owner.toString() !== userId) {
    throw new NotFoundError("Account not found", ErrorKeys.accounts.notFound);
  }
  return account;
}

export async function getAccountOrThrow(id: string): Promise<IAccount> {
  const account = await accountRepository.findById(id);
  if (!account)
    throw new NotFoundError("Account not found", ErrorKeys.accounts.notFound);
  return account;
}

export function listUserAccounts(
  userId: string,
  page: Pagination,
  includeClosed: boolean,
) {
  return accountRepository.listByOwner(userId, page, includeClosed);
}

export async function createAccount(
  userId: string,
  input: CreateAccountInput,
): Promise<IAccount> {
  const open = await accountRepository.countOpenByOwner(userId);
  if (open >= env().MAX_ACCOUNTS_PER_USER) {
    throw new ConflictError(
      "Too many open accounts",
      ErrorKeys.accounts.limitReached,
    );
  }
  return accountRepository.create({
    owner: new Types.ObjectId(userId),
    name: input.name,
    type: input.type,
    currency: input.currency,
  });
}

export async function renameAccount(
  id: string,
  userId: string,
  input: UpdateAccountInput,
): Promise<IAccount> {
  const account = await getOwnedAccount(id, userId);
  if (account.status === AccountStatus.CLOSED) {
    throw new BadRequestError(
      "Account is closed",
      ErrorKeys.accounts.alreadyClosed,
    );
  }
  const updated = await accountRepository.rename(id, input.name);
  if (!updated)
    throw new NotFoundError("Account not found", ErrorKeys.accounts.notFound);
  return updated;
}

/**
 * Accounts are closed, never deleted: their transactions must stay readable.
 * Only an active account with a zero balance and nothing in flight can close.
 */
export async function closeAccount(
  id: string,
  userId: string,
): Promise<IAccount> {
  const account = await getOwnedAccount(id, userId);

  if (account.status === AccountStatus.CLOSED) {
    throw new BadRequestError(
      "Account already closed",
      ErrorKeys.accounts.alreadyClosed,
    );
  }
  if (account.status !== AccountStatus.ACTIVE) {
    throw new BadRequestError(
      "Account is not active",
      ErrorKeys.accounts.notActive,
    );
  }
  if (account.balance !== 0) {
    throw new BadRequestError(
      "Cannot close an account with a non-zero balance",
      ErrorKeys.accounts.cannotDeleteNonZero,
    );
  }
  if (await transactionRepository.hasPendingForAccount(account._id)) {
    throw new ConflictError(
      "Account has transfers waiting for approval",
      ErrorKeys.accounts.hasPendingTransfers,
    );
  }

  // Re-checks balance and status atomically, in case money arrived meanwhile.
  const closed = await accountRepository.closeIfEmpty(id);
  if (!closed) {
    throw new BadRequestError(
      "Cannot close an account with a non-zero balance",
      ErrorKeys.accounts.cannotDeleteNonZero,
    );
  }
  return closed;
}

// ---- Admin operations -------------------------------------------------------

export function listAccountsOfUser(userId: string) {
  return accountRepository.listAllByOwner(userId);
}

/** Freezes or unfreezes an account. Closed accounts stay closed. */
export async function setAccountStatus(
  actor: UserContext,
  id: string,
  status: AccountStatus.ACTIVE | AccountStatus.FROZEN,
): Promise<IAccount> {
  const account = await getAccountOrThrow(id);
  if (account.status === AccountStatus.CLOSED) {
    throw new BadRequestError(
      "Account is closed",
      ErrorKeys.accounts.alreadyClosed,
    );
  }
  if (account.status === status) return account;

  return runInTransaction(async (session) => {
    const updated = await accountRepository.setStatus(
      id,
      [AccountStatus.ACTIVE, AccountStatus.FROZEN],
      status,
      session,
    );
    if (!updated)
      throw new BadRequestError(
        "Account is closed",
        ErrorKeys.accounts.alreadyClosed,
      );
    await auditService.record(
      actor,
      AuditAction.ACCOUNT_STATUS_CHANGED,
      "account",
      updated._id,
      {
        from: account.status,
        to: status,
        accountNumber: account.accountNumber,
      },
      session,
    );
    return updated;
  });
}

/**
 * Books cash paid in at a branch. This is the only way money enters the
 * system, and it is recorded as a transaction like any other movement.
 */
export async function depositCash(
  actor: UserContext,
  accountId: string,
  input: DepositInput,
): Promise<ITransaction> {
  return runInTransaction(async (session) => {
    const account = await accountRepository.findById(accountId, session);
    if (!account)
      throw new NotFoundError("Account not found", ErrorKeys.accounts.notFound);

    const credited = await accountRepository.credit(
      account._id,
      input.amountCents,
      session,
      {
        requireActive: true,
      },
    );
    if (!credited) {
      throw new BadRequestError(
        "Account is not active",
        ErrorKeys.accounts.notActive,
      );
    }

    const deposit = await transactionRepository.create(
      {
        type: TransactionType.DEPOSIT,
        toAccount: account._id,
        toAccountNumber: account.accountNumber,
        toOwner: account.owner,
        title: input.title,
        amount: input.amountCents,
        currency: account.currency,
        status: TransactionStatus.COMPLETED,
        transactionDate: new Date(),
        executedBy: new Types.ObjectId(actor.id),
      },
      session,
    );

    await auditService.record(
      actor,
      AuditAction.DEPOSIT_BOOKED,
      "account",
      account._id,
      {
        amount: input.amountCents,
        currency: account.currency,
        transactionId: deposit._id,
      },
      session,
    );
    return deposit;
  });
}
