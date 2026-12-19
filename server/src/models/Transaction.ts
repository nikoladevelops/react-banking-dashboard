import mongoose, { Schema, type Types } from "mongoose";
import {
  TransactionStatus,
  TransactionType,
} from "../enums/transaction.enum.js";
import { Currency } from "../enums/currency.enum.js";

/**
 * One immutable entry per money movement. Every change to an account balance
 * is matched by exactly one of these, which is what makes balances auditable:
 *   balance = Σ completed credits − Σ (completed + pending) debits
 */
export interface ITransaction {
  _id: Types.ObjectId;
  type: TransactionType;

  /** Absent for deposits (the money comes from outside the bank). */
  fromAccount?: Types.ObjectId;
  fromAccountNumber?: string;
  fromOwner?: Types.ObjectId;

  toAccount: Types.ObjectId;
  toAccountNumber: string;
  toOwner: Types.ObjectId;

  title: string;
  description?: string;
  amount: number; // in cents, always positive
  currency: Currency;
  status: TransactionStatus;
  transactionDate: Date;

  executedBy: Types.ObjectId;
  reviewedBy?: Types.ObjectId;
  reviewedAt?: Date;
  rejectionReason?: string;

  /** Client-generated key that makes retrying a transfer safe. */
  idempotencyKey?: string;

  createdAt: Date;
  updatedAt: Date;
}

const transactionSchema = new Schema<ITransaction>(
  {
    type: {
      type: String,
      enum: Object.values(TransactionType),
      required: true,
      default: TransactionType.TRANSFER,
    },
    fromAccount: { type: Schema.Types.ObjectId, ref: "Account" },
    fromAccountNumber: { type: String },
    fromOwner: { type: Schema.Types.ObjectId, ref: "User" },

    toAccount: { type: Schema.Types.ObjectId, ref: "Account", required: true },
    toAccountNumber: { type: String, required: true },
    toOwner: { type: Schema.Types.ObjectId, ref: "User", required: true },

    title: { type: String, required: true, trim: true, maxlength: 100 },
    description: { type: String, trim: true, maxlength: 500 },
    amount: {
      type: Number,
      required: true,
      min: 1,
      validate: {
        validator: Number.isSafeInteger,
        message: "Amount must be a whole number of cents",
      },
    },
    currency: { type: String, enum: Object.values(Currency), required: true },
    status: {
      type: String,
      enum: Object.values(TransactionStatus),
      required: true,
    },
    transactionDate: { type: Date, default: Date.now },

    executedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    reviewedBy: { type: Schema.Types.ObjectId, ref: "User" },
    reviewedAt: { type: Date },
    rejectionReason: { type: String, trim: true, maxlength: 200 },

    idempotencyKey: { type: String },
  },
  { timestamps: true },
);

// History of a user ("my transactions") and of a single account.
transactionSchema.index({ fromOwner: 1, transactionDate: -1 });
transactionSchema.index({ toOwner: 1, transactionDate: -1 });
transactionSchema.index({ fromAccount: 1, transactionDate: -1 });
transactionSchema.index({ toAccount: 1, transactionDate: -1 });
// Admin approval queue.
transactionSchema.index({ status: 1, transactionDate: 1 });
// A given client key can only ever create one transfer per user.
transactionSchema.index(
  { executedBy: 1, idempotencyKey: 1 },
  {
    unique: true,
    partialFilterExpression: { idempotencyKey: { $type: "string" } },
  },
);

export default mongoose.model<ITransaction>("Transaction", transactionSchema);
