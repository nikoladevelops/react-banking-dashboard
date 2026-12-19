import { AccountStatus } from "../enums/account.enum.js";
import accountRepository from "../repositories/accountRepository.js";
import transactionRepository from "../repositories/transactionRepository.js";
import { runInTransaction } from "../utils/db.js";

export interface LedgerMismatch {
  accountId: string;
  accountNumber: string;
  currency: string;
  balance: number;
  expected: number;
  difference: number;
}

/** Any other broken invariant, with what is needed to investigate it. */
export type LedgerProblem =
  | {
      kind: "negativeBalance";
      accountNumber: string;
      currency: string;
      balance: number;
    }
  | {
      kind: "closedAccountHoldsMoney";
      accountNumber: string;
      currency: string;
      balance: number;
    }
  | {
      kind: "closedAccountHasPendingTransfer";
      accountNumber: string;
      pending: number;
    }
  | {
      kind: "pendingCountMismatch";
      accountNumber: string;
      recorded: number;
      actual: number;
    }
  | {
      kind: "currencyMismatch";
      accountNumber: string;
      accountCurrency: string;
      transactionCurrencies: string[];
    }
  | { kind: "unknownAccount"; accountId: string };

/**
 * Where every cent of a currency is: cash deposited into the bank must equal
 * what the accounts hold plus what is held for approval.
 */
export interface CurrencyBalance {
  currency: string;
  deposited: number;
  inAccounts: number;
  held: number;
  balanced: boolean;
}

export interface ReconciliationReport {
  ok: boolean;
  checkedAccounts: number;
  checkedTransactions: number;
  mismatches: LedgerMismatch[];
  problems: LedgerProblem[];
  currencies: CurrencyBalance[];
  checkedAt: Date;
}

/**
 * Recomputes every balance from the transaction history and compares it with
 * the cached value on the account:
 *   expected = Σ completed credits − Σ (completed + pending) debits
 * and checks the other invariants (no negative balances, closed accounts are
 * empty, pending counters, currencies, conservation per currency).
 *
 * All reads come from one snapshot (a read-only transaction with snapshot read
 * concern), so the report is exact even while transfers keep committing:
 * reading balances and history at two different moments would report
 * mismatches that do not exist.
 */
export async function reconcile(): Promise<ReconciliationReport> {
  const { accounts, ledger, totals } = await runInTransaction(
    async (session) => ({
      accounts: await accountRepository.forReconciliation(session),
      ledger: await transactionRepository.ledgerByAccount(session),
      totals: await transactionRepository.totalsByCurrency(session),
    }),
  );

  const byAccount = new Map(ledger.map((e) => [e.account.toString(), e]));
  const mismatches: LedgerMismatch[] = [];
  const problems: LedgerProblem[] = [];
  const inAccounts = new Map<string, number>();

  for (const account of accounts) {
    const id = account._id.toString();
    const entry = byAccount.get(id);
    byAccount.delete(id);
    const { accountNumber, balance, currency } = account;

    const expected = (entry?.credits ?? 0) - (entry?.debits ?? 0);
    if (expected !== balance) {
      mismatches.push({
        accountId: id,
        accountNumber,
        currency,
        balance,
        expected,
        difference: balance - expected,
      });
    }
    if (balance < 0) {
      problems.push({
        kind: "negativeBalance",
        accountNumber,
        currency,
        balance,
      });
    }

    const pending = entry?.pending ?? 0;
    if (account.status === AccountStatus.CLOSED) {
      if (balance !== 0)
        problems.push({
          kind: "closedAccountHoldsMoney",
          accountNumber,
          currency,
          balance,
        });
      if (pending > 0)
        problems.push({
          kind: "closedAccountHasPendingTransfer",
          accountNumber,
          pending,
        });
    }
    const recorded = account.pendingTransfers ?? 0;
    if (recorded !== pending) {
      problems.push({
        kind: "pendingCountMismatch",
        accountNumber,
        recorded,
        actual: pending,
      });
    }

    const foreign = (entry?.currencies ?? []).filter((c) => c !== currency);
    if (foreign.length > 0) {
      problems.push({
        kind: "currencyMismatch",
        accountNumber,
        accountCurrency: currency,
        transactionCurrencies: foreign,
      });
    }

    inAccounts.set(currency, (inAccounts.get(currency) ?? 0) + balance);
  }

  // History that points at accounts which do not exist.
  for (const accountId of byAccount.keys()) {
    problems.push({ kind: "unknownAccount", accountId });
  }

  const totalsByCurrency = new Map(totals.map((t) => [t.currency, t]));
  const currencies = [
    ...new Set([...inAccounts.keys(), ...totalsByCurrency.keys()]),
  ]
    .sort()
    .map((currency): CurrencyBalance => {
      const deposited = totalsByCurrency.get(currency)?.deposited ?? 0;
      const held = totalsByCurrency.get(currency)?.held ?? 0;
      const inAccountsTotal = inAccounts.get(currency) ?? 0;
      return {
        currency,
        deposited,
        inAccounts: inAccountsTotal,
        held,
        balanced: inAccountsTotal + held === deposited,
      };
    });

  return {
    ok:
      mismatches.length === 0 &&
      problems.length === 0 &&
      currencies.every((c) => c.balanced),
    checkedAccounts: accounts.length,
    checkedTransactions: totals.reduce((sum, t) => sum + t.transactions, 0),
    mismatches,
    problems,
    currencies,
    checkedAt: new Date(),
  };
}
