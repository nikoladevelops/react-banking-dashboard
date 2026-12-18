export default interface AccountResponseDTO {
  id: string;
  accountNumber: string;
  name: string;
  type: string;
  currency: string;
  /** In cents. */
  balance: number;
  /** Transfers waiting for approval that involve this account (blocks closing it). */
  pendingTransfers: number;
  status: string;
  owner: string;
  closedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}
