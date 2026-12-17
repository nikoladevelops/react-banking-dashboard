export enum TransactionStatus {
  /** Large transfer: the sender has been debited, waiting for an admin. */
  PENDING = "pending",
  COMPLETED = "completed",
  /** Rejected by an admin: the sender has been refunded. */
  REJECTED = "rejected",
}

export enum TransactionType {
  /** Money moved between two accounts of this bank. */
  TRANSFER = "transfer",
  /** Cash paid in at a branch, booked by an admin. */
  DEPOSIT = "deposit",
}
