import { useTranslation } from "react-i18next";
import { useAllAccounts } from "../../hooks/useAccountHooks";
import { useUserStore } from "../../userStore";
import { formatMoney } from "../../utility/money";
import { Accounts } from "./Accounts";
import { Transactions } from "./Transactions";

function totalsByCurrency(accounts: { currency: string; balance: number }[]) {
  const totals = new Map<string, number>();
  for (const { currency, balance } of accounts) {
    totals.set(currency, (totals.get(currency) ?? 0) + balance);
  }
  return [...totals.entries()];
}

export default function UserDashboard() {
  const { t, i18n } = useTranslation();
  const user = useUserStore((state) => state.user);
  const { data: accounts = [] } = useAllAccounts();
  const totals = totalsByCurrency(accounts);

  return (
    <div className="flex w-full max-w-5xl flex-col gap-10">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-gray-900 dark:text-white">
            {t("dashboard.greeting", { name: user?.username ?? "" })}
          </h1>
          <p className="text-gray-600 dark:text-gray-400">
            {t("dashboard.subtitle")}
          </p>
        </div>
        {totals.length > 0 && (
          <dl className="flex flex-wrap gap-6">
            {totals.map(([currency, cents]) => (
              <div key={currency} className="text-right">
                <dt className="text-sm text-gray-500 dark:text-gray-400">
                  {t("dashboard.totalBalance", { currency })}
                </dt>
                <dd className="text-2xl font-bold tabular-nums text-gray-900 dark:text-white">
                  {formatMoney(cents, currency, i18n.language)}
                </dd>
              </div>
            ))}
          </dl>
        )}
      </header>
      <Accounts />
      <Transactions />
    </div>
  );
}
