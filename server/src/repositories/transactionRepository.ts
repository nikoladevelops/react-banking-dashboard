import { Types, type ClientSession, type QueryFilter } from "mongoose";
import Transaction, { type ITransaction } from "../models/Transaction.js";
import {
  TransactionStatus,
  TransactionType,
} from "../enums/transaction.enum.js";
import type { Pagination } from "../validation/common.js";

type Id = string | Types.ObjectId;
export type NewTransaction = Omit<
  ITransaction,
  "_id" | "createdAt" | "updatedAt"
>;

interface SideTotals {
  _id: Types.ObjectId;
  amount: number;
  pending: number;
  currencies: string[];
}

export interface LedgerEntry {
  account: Types.ObjectId;
  /** Completed money in. */
  credits: number;
  /** Money out: completed, or held while waiting for approval. */
  debits: number;
  /** Transfers waiting for approval, in either direction. */
  pending: number;
  currencies: string[];
}

export interface CurrencyTotals {
  currency: string;
  deposited: number;
  held: number;
  transactions: number;
}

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
    session?: ClientSession,
  ): Promise<ITransaction | null> {
    return Transaction.findOne({ executedBy, idempotencyKey })
      .session(session ?? null)
      .lean<ITransaction>();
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
        // Four eyes: not the sender, and not someone whose account it touches.
        executedBy: { $ne: reviewer },
        fromOwner: { $ne: reviewer },
        toOwner: { $ne: reviewer },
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
   * What the history says about every account it mentions: completed money
   * in, money out (completed or held for approval), the number of transfers
   * waiting for approval, and the currencies used. Run inside a snapshot.
   */
  async ledgerByAccount(session: ClientSession): Promise<LedgerEntry[]> {
    const completed = { $eq: ["$status", TransactionStatus.COMPLETED] };
    const pending = { $eq: ["$status", TransactionStatus.PENDING] };

    const [incoming, outgoing] = [
      await Transaction.aggregate<SideTotals>([
        {
          $group: {
            _id: "$toAccount",
            amount: { $sum: { $cond: [completed, "$amount", 0] } },
            pending: { $sum: { $cond: [pending, 1, 0] } },
            currencies: { $addToSet: "$currency" },
          },
        },
      ]).session(session),
      // Sequential: operations on one session must not run in parallel.
      await Transaction.aggregate<SideTotals>([
        { $match: { fromAccount: { $exists: true } } },
        {
          $group: {
            _id: "$fromAccount",
            amount: {
              $sum: {
                $cond: [{ $or: [completed, pending] }, "$amount", 0],
              },
            },
            pending: { $sum: { $cond: [pending, 1, 0] } },
            currencies: { $addToSet: "$currency" },
          },
        },
      ]).session(session),
    ];

    const entries = new Map<string, LedgerEntry>();
    const entryFor = (id: Types.ObjectId) => {
      const key = id.toString();
      let entry = entries.get(key);
      if (!entry) {
        entry = {
          account: id,
          credits: 0,
          debits: 0,
          pending: 0,
          currencies: [],
        };
        entries.set(key, entry);
      }
      return entry;
    };
    for (const side of incoming) {
      const entry = entryFor(side._id);
      entry.credits += side.amount;
      entry.pending += side.pending;
      entry.currencies = [
        ...new Set([...entry.currencies, ...side.currencies]),
      ];
    }
    for (const side of outgoing) {
      const entry = entryFor(side._id);
      entry.debits += side.amount;
      entry.pending += side.pending;
      entry.currencies = [
        ...new Set([...entry.currencies, ...side.currencies]),
      ];
    }
    return [...entries.values()];
  }

  /** Cash that entered the bank and money held for approval, per currency. */
  async totalsByCurrency(session: ClientSession): Promise<CurrencyTotals[]> {
    return Transaction.aggregate<CurrencyTotals>([
      {
        $group: {
          _id: "$currency",
          deposited: {
            $sum: {
              $cond: [
                {
                  $and: [
                    { $eq: ["$type", TransactionType.DEPOSIT] },
                    { $eq: ["$status", TransactionStatus.COMPLETED] },
                  ],
                },
                "$amount",
                0,
              ],
            },
          },
          held: {
            $sum: {
              $cond: [
                { $eq: ["$status", TransactionStatus.PENDING] },
                "$amount",
                0,
              ],
            },
          },
          transactions: { $sum: 1 },
        },
      },
      {
        $project: {
          _id: 0,
          currency: "$_id",
          deposited: 1,
          held: 1,
          transactions: 1,
        },
      },
      { $sort: { currency: 1 } },
    ]).session(session);
  }
}

export default new TransactionRepository();
