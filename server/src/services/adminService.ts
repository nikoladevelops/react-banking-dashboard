import { AccountStatus } from "../enums/account.enum.js";
import { Role } from "../enums/role.enum.js";
import { TransactionStatus } from "../enums/transaction.enum.js";
import accountRepository from "../repositories/accountRepository.js";
import transactionRepository from "../repositories/transactionRepository.js";
import userRepository from "../repositories/userRepository.js";

export interface AdminStats {
  users: { total: number; blocked: number; admins: number };
  accounts: { active: number; frozen: number; closed: number };
  pendingTransfers: number;
  balancesByCurrency: { currency: string; total: number; accounts: number }[];
}

export async function getStats(): Promise<AdminStats> {
  const [
    totalUsers,
    blockedUsers,
    admins,
    activeAccounts,
    frozenAccounts,
    closedAccounts,
    pendingTransfers,
    balancesByCurrency,
  ] = await Promise.all([
    userRepository.count(),
    userRepository.count({ isBlocked: true }),
    userRepository.count({ role: Role.ADMIN }),
    accountRepository.count({ status: AccountStatus.ACTIVE }),
    accountRepository.count({ status: AccountStatus.FROZEN }),
    accountRepository.count({ status: AccountStatus.CLOSED }),
    transactionRepository.count({ status: TransactionStatus.PENDING }),
    accountRepository.totalsByCurrency(),
  ]);

  return {
    users: { total: totalUsers, blocked: blockedUsers, admins },
    accounts: {
      active: activeAccounts,
      frozen: frozenAccounts,
      closed: closedAccounts,
    },
    pendingTransfers,
    balancesByCurrency,
  };
}
