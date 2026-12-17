import { useTranslation } from "react-i18next";
import { useAdminStats } from "../../hooks/useAdminHooks";
import { formatMoney } from "../../utility/money";
import { ErrorState, LoadingState } from "../ui/States";
import { cardClass } from "../ui/styles";

export function StatsPanel() {
  const { t, i18n } = useTranslation();
  const { data, isLoading, error, refetch } = useAdminStats();

  if (isLoading) return <LoadingState />;
  if (error || !data)
    return <ErrorState error={error} onRetry={() => refetch()} />;

  const tiles: [string, string][] = [
    [t("admin.stats.customers"), String(data.users.total)],
    [t("admin.stats.blocked"), String(data.users.blocked)],
    [t("admin.stats.activeAccounts"), String(data.accounts.active)],
    [t("admin.stats.frozenAccounts"), String(data.accounts.frozen)],
    [t("admin.stats.pending"), String(data.pendingTransfers)],
    ...data.balancesByCurrency.map(({ currency, total }): [string, string] => [
      t("admin.stats.holdings", { currency }),
      formatMoney(total, currency, i18n.language),
    ]),
  ];

  return (
    <dl className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4">
      {tiles.map(([label, value]) => (
        <div key={label} className={cardClass}>
          <dt className="text-sm text-gray-500 dark:text-gray-400">{label}</dt>
          <dd className="mt-1 text-2xl font-bold tabular-nums text-gray-900 dark:text-white">
            {value}
          </dd>
        </div>
      ))}
    </dl>
  );
}
