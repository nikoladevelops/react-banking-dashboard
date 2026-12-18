import type { ClientSession, QueryFilter, Types } from "mongoose";
import Account, { type IAccount } from "../models/Account.js";
import { AccountStatus } from "../enums/account.enum.js";
import type { AccountType } from "../enums/account.enum.js";
import type { Currency } from "../enums/currency.enum.js";
import { generateIban } from "../utils/iban.js";
import { MAX_BALANCE_CENTS } from "../utils/money.js";
import type { Pagination } from "../validation/common.js";

type Id = string | Types.ObjectId;

/** Why a credit did not happen (the balance is unchanged in every case). */
export type CreditResult = "credited" | "notActive" | "balanceLimit";

export type ReconciliationAccount = Pick<
  IAccount,
  | "_id"
  | "accountNumber"
  | "balance"
  | "currency"
  | "status"
  | "pendingTransfers"
>;

/**
 * Every write that moves money is a single conditional update: the condition
 * (enough money, account active, ...) and the change are applied atomically by
 * MongoDB, so no interleaving of requests can slip between a check and a write.
 * Callers run them inside a transaction, which makes several of them atomic
 * together.
 */
class AccountRepository {
  async findById(id: Id, session?: ClientSession): Promise<IAccount | null> {
    return Account.findById(id)
      .session(session ?? null)
      .lean<IAccount>();
  }

  async findByAccountNumber(
    accountNumber: string,
    session?: ClientSession,
  ): Promise<IAccount | null> {
    return Account.findOne({ accountNumber })
      .session(session ?? null)
      .lean<IAccount>();
  }

  async listByOwner(
    owner: Id,
    page: Pagination,
    includeClosed = false,
  ): Promise<{ items: IAccount[]; total: number }> {
    const filter: QueryFilter<IAccount> = { owner };
    if (!includeClosed) filter.status = { $ne: AccountStatus.CLOSED };

    const [items, total] = await Promise.all([
      Account.find(filter)
        .sort({ createdAt: 1, _id: 1 })
        .skip(page.offset)
        .limit(page.limit)
        .lean<IAccount[]>(),
      Account.countDocuments(filter),
    ]);
    return { items, total };
  }

  async listAllByOwner(owner: Id): Promise<IAccount[]> {
    return Account.find({ owner }).sort({ createdAt: 1 }).lean<IAccount[]>();
  }

  async countOpenByOwner(owner: Id, session?: ClientSession): Promise<number> {
    return Account.countDocuments({
      owner,
      status: { $ne: AccountStatus.CLOSED },
    }).session(session ?? null);
  }

  async countByOwner(owner: Id, session?: ClientSession): Promise<number> {
    return Account.countDocuments({ owner }).session(session ?? null);
  }

  /** Inserts an empty, active account with a fresh IBAN. */
  async create(
    data: {
      owner: Types.ObjectId;
      name: string;
      type: AccountType;
      currency: Currency;
    },
    session: ClientSession,
  ): Promise<IAccount> {
    const account = await new Account({
      ...data,
      accountNumber: generateIban(),
      balance: 0,
      pendingTransfers: 0,
      status: AccountStatus.ACTIVE,
    }).save({ session });
    return account.toObject();
  }

  async rename(id: Id, name: string): Promise<IAccount | null> {
    return Account.findOneAndUpdate(
      { _id: id, status: { $ne: AccountStatus.CLOSED } },
      { $set: { name } },
      { returnDocument: "after", runValidators: true },
    ).lean<IAccount>();
  }

  /**
   * Closes only an active account that is empty and has no transfer waiting
   * for approval, checked atomically with the close itself.
   */
  async closeIfEmpty(id: Id): Promise<IAccount | null> {
    return Account.findOneAndUpdate(
      {
        _id: id,
        status: AccountStatus.ACTIVE,
        balance: 0,
        // null also matches documents created before the field existed.
        pendingTransfers: { $in: [0, null] },
      },
      { $set: { status: AccountStatus.CLOSED, closedAt: new Date() } },
      { returnDocument: "after" },
    ).lean<IAccount>();
  }

  /** Moves the account from `from` to `to`; null if it was not in `from`. */
  async setStatus(
    id: Id,
    from: AccountStatus,
    to: AccountStatus,
    session: ClientSession,
  ): Promise<IAccount | null> {
    return Account.findOneAndUpdate(
      { _id: id, status: from },
      { $set: { status: to } },
      { returnDocument: "after", session },
    ).lean<IAccount>();
  }

  /**
   * Debits only an active account with enough money: the guard that prevents
   * overdrafts however many transfers run at once. With `holdForApproval` the
   * account also records that a transfer is waiting for review.
   */
  async debitIfSufficient(
    id: Id,
    amountCents: number,
    session: ClientSession,
    options: { holdForApproval: boolean },
  ): Promise<boolean> {
    const result = await Account.updateOne(
      { _id: id, status: AccountStatus.ACTIVE, balance: { $gte: amountCents } },
      {
        $inc: {
          balance: -amountCents,
          ...(options.holdForApproval ? { pendingTransfers: 1 } : {}),
        },
      },
      { session },
    );
    return result.modifiedCount === 1;
  }

  /**
   * Credits the account if it may receive money (active; frozen too when
   * `allowFrozen`, used for refunds) and stays under MAX_BALANCE_CENTS.
   */
  async credit(
    id: Id,
    amountCents: number,
    session: ClientSession,
    options: { allowFrozen: boolean } = { allowFrozen: false },
  ): Promise<CreditResult> {
    const receivable = options.allowFrozen
      ? [AccountStatus.ACTIVE, AccountStatus.FROZEN]
      : [AccountStatus.ACTIVE];
    const result = await Account.updateOne(
      {
        _id: id,
        status: { $in: receivable },
        balance: { $lte: MAX_BALANCE_CENTS - amountCents },
      },
      { $inc: { balance: amountCents } },
      { session },
    );
    if (result.modifiedCount === 1) return "credited";

    const account = await this.findById(id, session);
    return account && receivable.includes(account.status)
      ? "balanceLimit"
      : "notActive";
  }

  /** Marks an incoming transfer waiting for approval; only active accounts take one. */
  async reserveIncoming(id: Id, session: ClientSession): Promise<boolean> {
    const result = await Account.updateOne(
      { _id: id, status: AccountStatus.ACTIVE },
      { $inc: { pendingTransfers: 1 } },
      { session },
    );
    return result.modifiedCount === 1;
  }

  /** Undoes reserveIncoming / the hold of debitIfSufficient once a transfer is reviewed. */
  async releasePending(id: Id, session: ClientSession): Promise<boolean> {
    const result = await Account.updateOne(
      { _id: id, pendingTransfers: { $gt: 0 } },
      { $inc: { pendingTransfers: -1 } },
      { session },
    );
    return result.modifiedCount === 1;
  }

  async count(filter: QueryFilter<IAccount> = {}): Promise<number> {
    return Account.countDocuments(filter);
  }

  async totalsByCurrency(): Promise<
    { currency: string; total: number; accounts: number }[]
  > {
    return Account.aggregate<{
      currency: string;
      total: number;
      accounts: number;
    }>([
      { $match: { status: { $ne: AccountStatus.CLOSED } } },
      {
        $group: {
          _id: "$currency",
          total: { $sum: "$balance" },
          accounts: { $sum: 1 },
        },
      },
      { $project: { _id: 0, currency: "$_id", total: 1, accounts: 1 } },
      { $sort: { currency: 1 } },
    ]);
  }

  async forReconciliation(
    session: ClientSession,
  ): Promise<ReconciliationAccount[]> {
    return Account.find(
      {},
      {
        accountNumber: 1,
        balance: 1,
        currency: 1,
        status: 1,
        pendingTransfers: 1,
      },
    )
      .session(session)
      .lean<ReconciliationAccount[]>();
  }
}

export default new AccountRepository();
