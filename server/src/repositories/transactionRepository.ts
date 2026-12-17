import { Types, type ClientSession, type QueryFilter } from "mongoose";
import Transaction, { type ITransaction } from "../models/Transaction.js";
import { TransactionStatus } from "../enums/transaction.enum.js";
import type { Pagination } from "../validation/common.js";

type Id = string | Types.ObjectId;
export type NewTransaction = Omit<
  ITransaction,
  "_id" | "createdAt" | "updatedAt"
>;

class TransactionRepository {
  async create(
    data: NewTransaction,
    session: ClientSession,
  ): Promise<ITransaction> {
    const [created] = await Transaction.create([data], { session });
    if (!created) throw new Error("Transaction insert returned nothing");
    return created.toObject();
  }

  async findById(
    id: Id,
    session?: ClientSession,
  ): Promise<ITransaction | null> {
    return Transaction.findById(id)
      .session(session ?? null)
      .lean<ITransaction>();
  }

  async findByIdempotencyKey(
    executedBy: Id,
    idempotencyKey: string,
  ): Promise<ITransaction | null> {
    return Transaction.findOne({
      executedBy,
      idempotencyKey,
    }).lean<ITransaction>();
  }

  /** Everything the user sent or received, optionally for one account only. */
  async listForUser(
    userId: Id,
    page: Pagination,
    accountId?: Id,
  ): Promise<{ items: ITransaction[]; total: number }> {
    const user = new Types.ObjectId(String(userId));
    const filter: QueryFilter<ITransaction> = accountId
      ? {
          $or: [
            {
              fromAccount: new Types.ObjectId(String(accountId)),
              fromOwner: user,
            },
            { toAccount: new Types.ObjectId(String(accountId)), toOwner: user },
          ],
        }
      : { $or: [{ fromOwner: user }, { toOwner: user }] };

    const [items, total] = await Promise.all([
      Transaction.find(filter)
        .sort({ transactionDate: -1, _id: -1 })
        .skip(page.offset)
        .limit(page.limit)
        .lean<ITransaction[]>(),
      Transaction.countDocuments(filter),
    ]);
    return { items, total };
  }

  async listByStatus(
    status: TransactionStatus,
    page: Pagination,
  ): Promise<{ items: ITransaction[]; total: number }> {
    const filter = { status };
    const [items, total] = await Promise.all([
      Transaction.find(filter)
        .sort({ transactionDate: 1, _id: 1 })
        .skip(page.offset)
        .limit(page.limit)
        .lean<ITransaction[]>(),
      Transaction.countDocuments(filter),
    ]);
    return { items, total };
  }

  async hasPendingForAccount(accountId: Id): Promise<boolean> {
    const found = await Transaction.exists({
      status: TransactionStatus.PENDING,
      $or: [{ fromAccount: accountId }, { toAccount: accountId }],
    });
    return found !== null;
  }

  /**
   * Moves a pending transfer to its final state. Atomic: of two admins acting
   * at the same moment, only one gets a document back.
   */
  async review(
    id: Id,
    reviewer: Types.ObjectId,
    status: TransactionStatus.COMPLETED | TransactionStatus.REJECTED,
    session: ClientSession,
    rejectionReason?: string,
  ): Promise<ITransaction | null> {
    return Transaction.findOneAndUpdate(
      {
        _id: id,
        status: TransactionStatus.PENDING,
        executedBy: { $ne: reviewer },
      },
      {
        $set: {
          status,
          reviewedBy: reviewer,
          reviewedAt: new Date(),
          ...(rejectionReason ? { rejectionReason } : {}),
        },
      },
      { returnDocument: "after", session },
    ).lean<ITransaction>();
  }

  async count(filter: QueryFilter<ITransaction> = {}): Promise<number> {
    return Transaction.countDocuments(filter);
  }

  /**
   * Per-account totals from the transaction history, used to prove that the
   * cached balances are correct.
   */
  async ledgerTotals(): Promise<
    { account: Types.ObjectId; credits: number; debits: number }[]
  > {
    return Transaction.aggregate<{
      account: Types.ObjectId;
      credits: number;
      debits: number;
    }>([
      {
        $facet: {
          credits: [
            { $match: { status: TransactionStatus.COMPLETED } },
            { $group: { _id: "$toAccount", amount: { $sum: "$amount" } } },
          ],
          debits: [
            {
              $match: {
                fromAccount: { $exists: true },
                status: {
                  $in: [TransactionStatus.COMPLETED, TransactionStatus.PENDING],
                },
              },
            },
            { $group: { _id: "$fromAccount", amount: { $sum: "$amount" } } },
          ],
        },
      },
      {
        $project: {
          entries: {
            $concatArrays: [
              {
                $map: {
                  input: "$credits",
                  in: {
                    account: "$$this._id",
                    credits: "$$this.amount",
                    debits: 0,
                  },
                },
              },
              {
                $map: {
                  input: "$debits",
                  in: {
                    account: "$$this._id",
                    credits: 0,
                    debits: "$$this.amount",
                  },
                },
              },
            ],
          },
        },
      },
      { $unwind: "$entries" },
      {
        $group: {
          _id: "$entries.account",
          credits: { $sum: "$entries.credits" },
          debits: { $sum: "$entries.debits" },
        },
      },
      { $project: { _id: 0, account: "$_id", credits: 1, debits: 1 } },
    ]);
  }
}

export default new TransactionRepository();
