import type TransactionResponseDTO from "../dtos/transaction/TransactionResponseDTO.js";
import type { TransactionDirection } from "../dtos/transaction/TransactionResponseDTO.js";
import type { ITransaction } from "../models/Transaction.js";

export function directionFor(
  tx: ITransaction,
  viewerId: string,
): TransactionDirection {
  const sent = tx.fromOwner?.toString() === viewerId;
  const received = tx.toOwner.toString() === viewerId;
  if (sent && received) return "internal";
  return sent ? "outgoing" : "incoming";
}

function base(tx: ITransaction): TransactionResponseDTO {
  return {
    id: tx._id.toString(),
    type: tx.type,
    ...(tx.fromAccountNumber
      ? { fromAccountNumber: tx.fromAccountNumber }
      : {}),
    toAccountNumber: tx.toAccountNumber,
    title: tx.title,
    ...(tx.description ? { description: tx.description } : {}),
    amount: tx.amount,
    currency: tx.currency,
    status: tx.status,
    transactionDate: tx.transactionDate,
    ...(tx.reviewedAt ? { reviewedAt: tx.reviewedAt } : {}),
    ...(tx.rejectionReason ? { rejectionReason: tx.rejectionReason } : {}),
    createdAt: tx.createdAt,
    updatedAt: tx.updatedAt,
  };
}

/** Customer view: no internal user IDs, plus the direction relative to them. */
export function toTransactionResponse(
  tx: ITransaction,
  viewerId: string,
): TransactionResponseDTO {
  return { ...base(tx), direction: directionFor(tx, viewerId) };
}

export function toAdminTransactionResponse(
  tx: ITransaction,
): TransactionResponseDTO {
  return {
    ...base(tx),
    executedBy: tx.executedBy.toString(),
    ...(tx.fromOwner ? { fromOwner: tx.fromOwner.toString() } : {}),
    toOwner: tx.toOwner.toString(),
    ...(tx.reviewedBy ? { reviewedBy: tx.reviewedBy.toString() } : {}),
  };
}
