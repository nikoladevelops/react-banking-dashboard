import { useTranslation } from "react-i18next";
import { useReconciliation } from "../../hooks/useAdminHooks";
import { formatDateTime } from "../../utility/format";
import { formatIban } from "../../utility/iban";
import { formatMoney } from "../../utility/money";
import { ErrorState, LoadingState } from "../ui/States";
import { button } from "../ui/styles";

export function ReconciliationPanel() {
  const { t, i18n } = useTranslation();
  const { data, isLoading, isFetching, error, refetch } = useReconciliation();

  return (
    <div className="space-y-3">
      <p className="text-sm text-gray-600 dark:text-gray-400">
        {t("admin.reconciliation.description")}
      </p>
      {isLoading ? (
        <LoadingState />
      ) : error || !data ? (
        <ErrorState error={error} onRetry={() => refetch()} />
      ) : data.mismatches.length === 0 ? (
        <p className="rounded-lg bg-green-50 p-3 font-medium text-green-900 dark:bg-green-950 dark:text-green-100">
          ✓ {t("admin.reconciliation.ok", { count: data.checkedAccounts })}
        </p>
      ) : (
        <div
          className="rounded-lg bg-red-50 p-3 text-red-900 dark:bg-red-950 dark:text-red-100"
          role="alert"
        >
          <p className="font-semibold">
            {t("admin.reconciliation.mismatch", {
              count: data.mismatches.length,
            })}
          </p>
          <ul className="mt-2 space-y-1 font-mono text-sm">
            {data.mismatches.map((m) => (
              <li key={m.accountId}>
                {formatIban(m.accountNumber)}:{" "}
                {formatMoney(m.balance, m.currency, i18n.language)} ≠{" "}
                {formatMoney(m.expected, m.currency, i18n.language)}
              </li>
            ))}
          </ul>
        </div>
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
          <span className="text-xs text-gray-500">
            {formatDateTime(data.checkedAt, i18n.language)}
          </span>
        )}
      </div>
    </div>
  );
}
