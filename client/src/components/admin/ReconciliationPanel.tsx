import { useTranslation } from "react-i18next";
import { useReconciliation } from "../../hooks/useAdminHooks";
import type { LedgerProblem, ReconciliationReport } from "../../types/api";
import { formatDateTime } from "../../utility/format";
import { formatIban } from "../../utility/iban";
import { formatMoney } from "../../utility/money";
import { ErrorState, LoadingState } from "../ui/States";
import { button } from "../ui/styles";

function describeProblem(
  problem: LedgerProblem,
  t: (key: string, options?: Record<string, unknown>) => string,
  money: (cents: number, currency: string) => string,
): string {
  const key = `admin.reconciliation.problems.${problem.kind}`;
  switch (problem.kind) {
    case "negativeBalance":
    case "closedAccountHoldsMoney":
      return t(key, {
        account: formatIban(problem.accountNumber),
        amount: money(problem.balance, problem.currency),
      });
    case "closedAccountHasPendingTransfer":
      return t(key, {
        account: formatIban(problem.accountNumber),
        count: problem.pending,
      });
    case "pendingCountMismatch":
      return t(key, {
        account: formatIban(problem.accountNumber),
        recorded: problem.recorded,
        actual: problem.actual,
      });
    case "currencyMismatch":
      return t(key, {
        account: formatIban(problem.accountNumber),
        currency: problem.accountCurrency,
        others: problem.transactionCurrencies.join(", "),
      });
    case "unknownAccount":
      return t(key, { id: problem.accountId });
  }
}

function Totals({ report }: { report: ReconciliationReport }) {
  const { t, i18n } = useTranslation();
  if (report.currencies.length === 0) return null;
  const money = (cents: number, currency: string) =>
    formatMoney(cents, currency, i18n.language);

  return (
    <table className="w-full text-sm">
      <caption className="mb-1 text-left text-xs text-gray-500 dark:text-gray-400">
        {t("admin.reconciliation.totals.caption")}
      </caption>
      <thead>
        <tr className="text-left text-xs text-gray-500 dark:text-gray-400">
          <th scope="col" className="py-1 font-medium">
            {t("admin.reconciliation.totals.currency")}
          </th>
          <th scope="col" className="py-1 text-right font-medium">
            {t("admin.reconciliation.totals.deposited")}
          </th>
          <th scope="col" className="py-1 text-right font-medium">
            {t("admin.reconciliation.totals.inAccounts")}
          </th>
          <th scope="col" className="py-1 text-right font-medium">
            {t("admin.reconciliation.totals.held")}
          </th>
        </tr>
      </thead>
      <tbody className="tabular-nums dark:text-gray-200">
        {report.currencies.map((c) => (
          <tr
            key={c.currency}
            className="border-t border-gray-100 dark:border-gray-800"
          >
            <th scope="row" className="py-1 text-left font-medium">
              <span
                aria-hidden="true"
                className={c.balanced ? "text-green-700" : "text-red-700"}
              >
                {c.balanced ? "✓" : "✗"}
              </span>{" "}
              {c.currency}
              <span className="sr-only">
                {" "}
                {t(
                  c.balanced
                    ? "admin.reconciliation.totals.balanced"
                    : "admin.reconciliation.totals.unbalanced",
                )}
              </span>
            </th>
            <td className="py-1 text-right">
              {money(c.deposited, c.currency)}
            </td>
            <td className="py-1 text-right">
              {money(c.inAccounts, c.currency)}
            </td>
            <td className="py-1 text-right">{money(c.held, c.currency)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function ReconciliationPanel() {
  const { t, i18n } = useTranslation();
  const { data, isLoading, isFetching, error, refetch } = useReconciliation();
  const money = (cents: number, currency: string) =>
    formatMoney(cents, currency, i18n.language);

  return (
    <div className="space-y-3">
      <p className="text-sm text-gray-600 dark:text-gray-400">
        {t("admin.reconciliation.description")}
      </p>
      {isLoading ? (
        <LoadingState />
      ) : error || !data ? (
        <ErrorState error={error} onRetry={() => refetch()} />
      ) : (
        <>
          {data.ok ? (
            <p className="rounded-lg bg-green-50 p-3 font-medium text-green-900 dark:bg-green-950 dark:text-green-100">
              ✓ {t("admin.reconciliation.ok", { count: data.checkedAccounts })}
            </p>
          ) : (
            <div
              className="space-y-2 rounded-lg bg-red-50 p-3 text-red-900 dark:bg-red-950 dark:text-red-100"
              role="alert"
            >
              {data.mismatches.length > 0 && (
                <>
                  <p className="font-semibold">
                    {t("admin.reconciliation.mismatch", {
                      count: data.mismatches.length,
                    })}
                  </p>
                  <ul className="space-y-1 font-mono text-sm">
                    {data.mismatches.map((m) => (
                      <li key={m.accountId}>
                        {formatIban(m.accountNumber)}:{" "}
                        {money(m.balance, m.currency)} ≠{" "}
                        {money(m.expected, m.currency)}
                      </li>
                    ))}
                  </ul>
                </>
              )}
              {data.problems.length > 0 && (
                <>
                  <p className="font-semibold">
                    {t("admin.reconciliation.problemsFound", {
                      count: data.problems.length,
                    })}
                  </p>
                  <ul className="list-disc space-y-1 pl-5 text-sm">
                    {data.problems.map((problem, i) => (
                      <li key={i}>{describeProblem(problem, t, money)}</li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          )}
          <Totals report={data} />
          <p className="text-xs text-gray-500 dark:text-gray-400">
            {t("admin.reconciliation.checked", {
              accounts: data.checkedAccounts,
              transactions: data.checkedTransactions,
            })}
          </p>
        </>
      )}
      <div className="flex items-center gap-3">
        <button
          type="button"
          className={button.secondary}
          disabled={isFetching}
          onClick={() => refetch()}
        >
          {isFetching ? t("common.processing") : t("admin.reconciliation.run")}
        </button>
        {data && (
          <span className="text-xs text-gray-500 dark:text-gray-400">
            {formatDateTime(data.checkedAt, i18n.language)}
          </span>
        )}
      </div>
    </div>
  );
}
