export default interface AccountResponseDTO {
  id: string;
  accountNumber: string;
  name: string;
  type: string;
  currency: string;
  /** In cents. */
  balance: number;
  status: string;
  owner: string;
  closedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}
