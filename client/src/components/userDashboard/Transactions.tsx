import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useAllAccounts } from "../../hooks/useAccountHooks";
import { useTransactions } from "../../hooks/useTransactionHooks";
import type { Transaction } from "../../types/api";
import { TransactionStatus } from "../../types/enums";
import { formatDate } from "../../utility/format";
import { formatIban } from "../../utility/iban";
import { formatMoney } from "../../utility/money";
import { CreateTransactionModal } from "../modals/CreateTransactionModal";
import { Badge } from "../ui/Badge";
import { transactionStatusTone } from "../ui/badgeTones";
import { Pagination } from "../ui/Pagination";
import { EmptyState, ErrorState, LoadingState } from "../ui/States";
import { button, inputClass } from "../ui/styles";

const PAGE_SIZE = 8;

function signedCents(tx: Transaction): number {
  return tx.direction === "outgoing" ? -tx.amount : tx.amount;
}

function amountColor(tx: Transaction): string {
  if (tx.status === TransactionStatus.REJECTED)
    return "text-gray-500 line-through dark:text-gray-400";
  if (tx.direction === "incoming") return "text-green-700 dark:text-green-400";
  if (tx.direction === "outgoing") return "text-gray-900 dark:text-white";
  return "text-gray-600 dark:text-gray-300";
}

export const Transactions = () => {
  const { t, i18n } = useTranslation();
  const [page, setPage] = useState(0);
  const [accountId, setAccountId] = useState("");
  const [isTransferOpen, setIsTransferOpen] = useState(false);
  const { data: accounts } = useAllAccounts();

  // The filtered account was closed: it left the list, so the menu would show
  // "All accounts" while the list still showed only that account.
  if (accountId && accounts && !accounts.some((a) => a.id === accountId)) {
    setAccountId("");
    setPage(0);
  }

  const { data, isLoading, error, refetch } = useTransactions(
    PAGE_SIZE,
    page * PAGE_SIZE,
    accountId || undefined,
  );
  const transactions = data?.items ?? [];

  return (
    <section className="w-full" aria-labelledby="transactions-heading">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2
          id="transactions-heading"
          className="text-2xl font-bold text-gray-800 dark:text-white"
        >
          {t("dashboard.transactions.title")}
        </h2>
        <div className="flex flex-wrap items-center gap-3">
          <label className="sr-only" htmlFor="transactions-account">
            {t("dashboard.transactions.filterLabel")}
          </label>
          <select
            id="transactions-account"
            value={accountId}
            onChange={(event) => {
              setAccountId(event.target.value);
              setPage(0);
            }}
            className={inputClass.replace("w-full", "w-auto")}
          >
            <option value="">{t("dashboard.transactions.allAccounts")}</option>
            {accounts?.map((account) => (
              <option key={account.id} value={account.id}>
                {account.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => setIsTransferOpen(true)}
            className={button.primary}
          >
            + {t("dashboard.transactions.newTransaction")}
          </button>
        </div>
      </div>

      {isLoading ? (
        <LoadingState />
      ) : error ? (
        <ErrorState error={error} onRetry={() => refetch()} />
      ) : transactions.length === 0 ? (
        <EmptyState message={t("dashboard.transactions.empty")} />
      ) : (
        <ul className="divide-y divide-gray-100 overflow-hidden rounded-xl border border-gray-200 bg-white dark:divide-gray-800 dark:border-gray-700 dark:bg-custom-dark">
          {transactions.map((tx) => (
            <li
              key={tx.id}
              className="flex flex-wrap items-start justify-between gap-3 p-4"
            >
              <div className="min-w-0">
                <p className="font-semibold text-gray-900 dark:text-white">
                  {tx.title}
                </p>
                <p className="text-sm text-gray-600 dark:text-gray-400">
                  {tx.type === "deposit" ? (
                    // Deposit titles default to "Cash deposit": don't say it twice.
                    tx.title !== t("dashboard.transactions.cashDeposit") &&
                    t("dashboard.transactions.cashDeposit")
                  ) : tx.direction === "incoming" ? (
                    <>
                      {t("dashboard.transactions.from")}{" "}
                      <span className="font-mono">
                        {formatIban(tx.fromAccountNumber ?? "")}
                      </span>
                    </>
                  ) : (
                    <>
                      {t("dashboard.transactions.to")}{" "}
                      <span className="font-mono">
                        {formatIban(tx.toAccountNumber)}
                      </span>
                    </>
                  )}
                </p>
                {tx.description && (
                  <p className="text-sm text-gray-500 dark:text-gray-400">
                    {tx.description}
                  </p>
                )}
                {tx.rejectionReason && (
                  <p className="text-sm text-red-700 dark:text-red-400">
                    {t("dashboard.transactions.rejectedBecause", {
                      reason: tx.rejectionReason,
                    })}
                  </p>
                )}
                <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                  {formatDate(tx.transactionDate, i18n.language)}
                </p>
              </div>
              <div className="flex flex-col items-end gap-1">
                <p
                  className={`text-lg font-bold tabular-nums ${amountColor(tx)}`}
                >
                  {formatMoney(signedCents(tx), tx.currency, i18n.language, {
                    signed: tx.direction !== "internal",
                  })}
                </p>
                {tx.status !== TransactionStatus.COMPLETED && (
                  <Badge tone={transactionStatusTone[tx.status] ?? "gray"}>
                    {t(`transactionStatus.${tx.status}`)}
                  </Badge>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      <Pagination
        page={page}
        pageSize={PAGE_SIZE}
        total={data?.total ?? 0}
        onChange={setPage}
      />

      {isTransferOpen && (
        <CreateTransactionModal onClose={() => setIsTransferOpen(false)} />
      )}
    </section>
  );
};
