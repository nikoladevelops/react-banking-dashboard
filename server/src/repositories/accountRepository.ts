import type { ClientSession, QueryFilter, Types } from "mongoose";
import Account, { type IAccount } from "../models/Account.js";
import { AccountStatus } from "../enums/account.enum.js";
import type { AccountType } from "../enums/account.enum.js";
import type { Currency } from "../enums/currency.enum.js";
import { generateIban } from "../utils/iban.js";
import { duplicateKeyField, isDuplicateKeyError } from "../utils/db.js";
import type { Pagination } from "../validation/common.js";

type Id = string | Types.ObjectId;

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

  async countOpenByOwner(owner: Id): Promise<number> {
    return Account.countDocuments({
      owner,
      status: { $ne: AccountStatus.CLOSED },
    });
  }

  async countByOwner(owner: Id): Promise<number> {
    return Account.countDocuments({ owner });
  }

  /** Creates an account with a fresh IBAN, retrying on the (unlikely) collision. */
  async create(data: {
    owner: Types.ObjectId;
    name: string;
    type: AccountType;
    currency: Currency;
  }): Promise<IAccount> {
    for (let attempt = 1; ; attempt++) {
      try {
        const account = await new Account({
          ...data,
          accountNumber: generateIban(),
          balance: 0,
          status: AccountStatus.ACTIVE,
        }).save();
        return account.toObject();
      } catch (err) {
        const collided =
          isDuplicateKeyError(err) &&
          duplicateKeyField(err) === "accountNumber";
        if (!collided || attempt >= 5) throw err;
      }
    }
  }

  async rename(id: Id, name: string): Promise<IAccount | null> {
    return Account.findByIdAndUpdate(
      id,
      { $set: { name } },
      { returnDocument: "after", runValidators: true },
    ).lean<IAccount>();
  }

  /** Closes only if still open with a zero balance (checked atomically). */
  async closeIfEmpty(id: Id): Promise<IAccount | null> {
    return Account.findOneAndUpdate(
      { _id: id, balance: 0, status: AccountStatus.ACTIVE },
      { $set: { status: AccountStatus.CLOSED, closedAt: new Date() } },
      { returnDocument: "after" },
    ).lean<IAccount>();
  }

  async setStatus(
    id: Id,
    from: AccountStatus[],
    to: AccountStatus,
    session: ClientSession,
  ): Promise<IAccount | null> {
    return Account.findOneAndUpdate(
      { _id: id, status: { $in: from } },
      { $set: { status: to } },
      { returnDocument: "after", session },
    ).lean<IAccount>();
  }

  /**
   * Debits only if the account is active and has enough money. The check and
   * the update are a single atomic operation, so concurrent transfers can never
   * overdraw the account.
   */
  async debitIfSufficient(
    id: Id,
    amountCents: number,
    session: ClientSession,
  ): Promise<boolean> {
    const result = await Account.updateOne(
      { _id: id, status: AccountStatus.ACTIVE, balance: { $gte: amountCents } },
      { $inc: { balance: -amountCents } },
      { session },
    );
    return result.modifiedCount === 1;
  }

  async credit(
    id: Id,
    amountCents: number,
    session: ClientSession,
    options: { requireActive: boolean },
  ): Promise<boolean> {
    const filter: QueryFilter<IAccount> = { _id: id };
    if (options.requireActive) filter.status = AccountStatus.ACTIVE;
    const result = await Account.updateOne(
      filter,
      { $inc: { balance: amountCents } },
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

  async allBalances(): Promise<
    Pick<IAccount, "_id" | "accountNumber" | "balance" | "currency">[]
  > {
    return Account.find(
      {},
      { accountNumber: 1, balance: 1, currency: 1 },
    ).lean();
  }
}

export default new AccountRepository();
