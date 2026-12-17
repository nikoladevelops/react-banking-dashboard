export type TransactionDirection = "incoming" | "outgoing" | "internal";

export default interface TransactionResponseDTO {
  id: string;
  type: string;
  fromAccountNumber?: string;
  toAccountNumber: string;
  title: string;
  description?: string;
  /** In cents, always positive: use `direction` for the sign. */
  amount: number;
  currency: string;
  status: string;
  /** Relative to the user viewing it. */
  direction?: TransactionDirection;
  transactionDate: Date;
  reviewedAt?: Date;
  rejectionReason?: string;
  createdAt: Date;
  updatedAt: Date;
  /** Admin views only. */
  executedBy?: string;
  fromOwner?: string;
  toOwner?: string;
  reviewedBy?: string;
}
