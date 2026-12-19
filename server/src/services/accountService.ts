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
import accountRepository from "../repositories/accountRepository.js";
import transactionRepository from "../repositories/transactionRepository.js";
import userRepository from "../repositories/userRepository.js";
import type { UserContext } from "../types/userContext.js";
import {
  duplicateKeyField,
  isDuplicateKeyError,
  runInTransaction,
} from "../utils/db.js";
import {
  AppError,
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ServiceUnavailableError,
  UnauthorizedError,
} from "../utils/errors.js";
import type { Pagination } from "../validation/common.js";
import type {
  CreateAccountInput,
  DepositInput,
  UpdateAccountInput,
} from "../validation/account.schemas.js";
import * as auditService from "./auditService.js";
import { assertCredited } from "./credits.js";
import { runOnce, type MoneyMovementResult } from "./idempotency.js";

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

/**
 * Opens an empty account. The limit check and the insert run in one
 * transaction that also writes the user document: two openings at the same
 * moment (or an opening and the deletion of the user) conflict on that write,
 * so the count can never be stale when the account is inserted.
 */
export async function createAccount(
  userId: string,
  input: CreateAccountInput,
): Promise<IAccount> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await runInTransaction(async (session) => {
        const owner = await userRepository.lockForAccountChange(
          userId,
          session,
        );
        if (!owner) {
          throw new UnauthorizedError(
            "User not found",
            ErrorKeys.auth.tokenInvalid,
          );
        }
        if (owner.isBlocked) {
          throw new ForbiddenError(
            "User account is blocked",
            ErrorKeys.auth.accountBlocked,
          );
        }
        const open = await accountRepository.countOpenByOwner(userId, session);
        if (open >= env().MAX_ACCOUNTS_PER_USER) {
          throw new ConflictError(
            "Too many open accounts",
            ErrorKeys.accounts.limitReached,
          );
        }
        return accountRepository.create(
          {
            owner: owner._id,
            name: input.name,
            type: input.type,
            currency: input.currency,
          },
          session,
        );
      });
    } catch (err) {
      // A random IBAN that already exists (one in billions) aborts the
      // transaction: start again with a new one.
      const ibanTaken =
        isDuplicateKeyError(err) && duplicateKeyField(err) === "accountNumber";
      if (!ibanTaken || attempt >= 5) throw err;
    }
  }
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
  // Re-checks "not closed" atomically with the rename.
  const updated = await accountRepository.rename(id, input.name);
  if (!updated) {
    throw new BadRequestError(
      "Account is closed",
      ErrorKeys.accounts.alreadyClosed,
    );
  }
  return updated;
}

/** The reason an account cannot be closed right now, or null if it can. */
function whyNotClosable(account: IAccount): AppError | null {
  if (account.status === AccountStatus.CLOSED) {
    return new BadRequestError(
      "Account already closed",
      ErrorKeys.accounts.alreadyClosed,
    );
  }
  if (account.status !== AccountStatus.ACTIVE) {
    return new BadRequestError(
      "Account is not active",
      ErrorKeys.accounts.notActive,
    );
  }
  if (account.balance !== 0) {
    return new BadRequestError(
      "Cannot close an account with a non-zero balance",
      ErrorKeys.accounts.cannotDeleteNonZero,
    );
  }
  if ((account.pendingTransfers ?? 0) > 0) {
    return new ConflictError(
      "Account has transfers waiting for approval",
      ErrorKeys.accounts.hasPendingTransfers,
    );
  }
  return null;
}

/**
 * Accounts are closed, never deleted: their transactions must stay readable.
 * Only an active, empty account with nothing waiting for approval can close,
 * and that condition is checked atomically with the close itself.
 */
export async function closeAccount(
  id: string,
  userId: string,
): Promise<IAccount> {
  let account = await getOwnedAccount(id, userId);
  // Accounts from before `pendingTransfers` existed: ask the history instead.
  if (
    account.pendingTransfers === undefined &&
    (await transactionRepository.hasPendingForAccount(account._id))
  ) {
    throw new ConflictError(
      "Account has transfers waiting for approval",
      ErrorKeys.accounts.hasPendingTransfers,
    );
  }

  for (let attempt = 1; attempt <= 3; attempt++) {
    const refusal = whyNotClosable(account);
    if (refusal) throw refusal;

    const closed = await accountRepository.closeIfEmpty(account._id);
    if (closed) return closed;

    // Something changed between the read and the close (money arrived and
    // left again, say): look again.
    const current = await accountRepository.findById(account._id);
    if (!current) {
      throw new NotFoundError("Account not found", ErrorKeys.accounts.notFound);
    }
    account = current;
  }
  throw new ServiceUnavailableError(
    "The account keeps changing, try again",
    ErrorKeys.server.busy,
  );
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
  const from =
    status === AccountStatus.ACTIVE
      ? AccountStatus.FROZEN
      : AccountStatus.ACTIVE;

  return runInTransaction(async (session) => {
    const updated = await accountRepository.setStatus(
      id,
      from,
      status,
      session,
    );
    if (!updated) {
      const current = await accountRepository.findById(id, session);
      if (!current) {
        throw new NotFoundError(
          "Account not found",
          ErrorKeys.accounts.notFound,
        );
      }
      // Already in the requested state: nothing to change or to audit.
      if (current.status === status) return current;
      throw new BadRequestError(
        "Account is closed",
        ErrorKeys.accounts.alreadyClosed,
      );
    }
    await auditService.record(
      actor,
      AuditAction.ACCOUNT_STATUS_CHANGED,
      "account",
      updated._id,
      { from, to: status, accountNumber: updated.accountNumber },
      session,
    );
    return updated;
  });
}

/**
 * Books cash paid in at a branch: the only way money enters the system,
 * recorded as a transaction like any other movement. With an Idempotency-Key,
 * a double click or a retry books it once.
 */
export async function depositCash(
  actor: UserContext,
  accountId: string,
  input: DepositInput,
  idempotencyKey?: string,
): Promise<MoneyMovementResult> {
  return runOnce(
    new Types.ObjectId(actor.id),
    idempotencyKey,
    (existing) =>
      existing.type === TransactionType.DEPOSIT &&
      existing.toAccount.equals(accountId) && // case-insensitive hex
      existing.amount === input.amountCents,
    async (session) => {
      const account = await accountRepository.findById(accountId, session);
      if (!account) {
        throw new NotFoundError(
          "Account not found",
          ErrorKeys.accounts.notFound,
        );
      }
      // Segregation of duties: nobody books cash into their own account.
      if (account.owner.equals(actor.id)) {
        throw new ForbiddenError(
          "You cannot book a deposit into your own account",
          ErrorKeys.accounts.cannotDepositToOwn,
        );
      }

      assertCredited(
        await accountRepository.credit(account._id, input.amountCents, session),
        ErrorKeys.accounts.notActive,
      );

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
          ...(idempotencyKey ? { idempotencyKey } : {}),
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
    },
  );
}
