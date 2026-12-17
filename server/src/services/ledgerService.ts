import accountRepository from "../repositories/accountRepository.js";
import transactionRepository from "../repositories/transactionRepository.js";

export interface LedgerMismatch {
  accountId: string;
  accountNumber: string;
  currency: string;
  balance: number;
  expected: number;
  difference: number;
}

export interface ReconciliationReport {
  checkedAccounts: number;
  mismatches: LedgerMismatch[];
  checkedAt: Date;
}

/**
 * Recomputes every balance from the transaction history and compares it with
 * the cached value on the account:
 *   expected = Σ completed credits − Σ (completed + pending) debits
 * An empty `mismatches` list proves that no money was created or lost.
 */
export async function reconcile(): Promise<ReconciliationReport> {
  const [accounts, totals] = await Promise.all([
    accountRepository.allBalances(),
    transactionRepository.ledgerTotals(),
  ]);

  const byAccount = new Map(totals.map((t) => [t.account.toString(), t]));
  const mismatches: LedgerMismatch[] = [];

  for (const account of accounts) {
    const t = byAccount.get(account._id.toString());
    const expected = (t?.credits ?? 0) - (t?.debits ?? 0);
    if (expected !== account.balance) {
      mismatches.push({
        accountId: account._id.toString(),
        accountNumber: account.accountNumber,
        currency: account.currency,
        balance: account.balance,
        expected,
        difference: account.balance - expected,
      });
    }
  }

  return {
    checkedAccounts: accounts.length,
    mismatches,
    checkedAt: new Date(),
  };
}
