import type AccountResponseDTO from "../dtos/account/AccountResponseDTO.js";
import type { IAccount } from "../models/Account.js";

export function toAccountResponse(account: IAccount): AccountResponseDTO {
  return {
    id: account._id.toString(),
    accountNumber: account.accountNumber,
    name: account.name,
    type: account.type,
    currency: account.currency,
    balance: account.balance,
    pendingTransfers: account.pendingTransfers ?? 0,
    status: account.status,
    owner: account.owner.toString(),
    ...(account.closedAt ? { closedAt: account.closedAt } : {}),
    createdAt: account.createdAt,
    updatedAt: account.updatedAt,
  };
}
