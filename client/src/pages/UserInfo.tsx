import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router";
import { DepositModal } from "../components/modals/DepositModal";
import { ConfirmationModal } from "../components/modals/ConfirmationModal";
import { ProfileDetails } from "../components/ProfileDetails";
import { Badge } from "../components/ui/Badge";
import { accountStatusTone } from "../components/ui/badgeTones";
import { EmptyState, ErrorState, LoadingState } from "../components/ui/States";
import { button, cardClass } from "../components/ui/styles";
import { errorMessageKey } from "../api/errors";
import { useSetAccountStatus, useUserAccounts } from "../hooks/useAdminHooks";
import {
  useBlockUser,
  useUnblockUser,
  useUserByUsername,
} from "../hooks/useUserHooks";
import { toast } from "../toastStore";
import type { Account } from "../types/api";
import { AccountStatus } from "../types/enums";
import { useUserStore } from "../userStore";
import { formatIban } from "../utility/iban";
import { formatMoney } from "../utility/money";

/** Admin view of one customer: profile, block/unblock, accounts, deposits. */
export default function UserInfo() {
  const { t, i18n } = useTranslation();
  const { username } = useParams<{ username: string }>();
  const me = useUserStore((state) => state.user);
  const { data: user, isLoading, error, refetch } = useUserByUsername(username);
  const accounts = useUserAccounts(user?.id);
  const block = useBlockUser();
  const unblock = useUnblockUser();
  const setStatus = useSetAccountStatus();
  const [confirmBlock, setConfirmBlock] = useState(false);
  const [depositTo, setDepositTo] = useState<Account | null>(null);

  if (isLoading) return <LoadingState />;
  // A failed background refetch keeps the loaded profile (and any open dialog).
  if (!user) {
    return (
      <div className="mx-auto max-w-3xl p-4 py-10">
        <ErrorState error={error} onRetry={() => refetch()} />
      </div>
    );
  }

  // Segregation of duties: the API refuses deposits into your own accounts.
  const isMe = user.id === me?.id;

  const toggleFrozen = (account: Account) => {
    const status =
      account.status === AccountStatus.FROZEN ? "active" : "frozen";
    setStatus.mutate(
      { id: account.id, status },
      {
        onSuccess: () =>
          toast.success(
            status === "frozen"
              ? "toasts.accountFrozen"
              : "toasts.accountUnfrozen",
          ),
        onError: (err) => toast.error(errorMessageKey(err)),
      },
    );
  };

  const toggleBlocked = async () => {
    if (user.isBlocked) {
      await unblock.mutateAsync(user.username);
      toast.success("toasts.userUnblocked");
    } else {
      await block.mutateAsync(user.username);
      toast.success("toasts.userBlocked");
    }
  };

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-6 p-4 py-10">
      <Link
        to="/admin"
        className="text-sm font-medium text-blue-700 hover:underline dark:text-blue-300"
      >
        ← {t("admin.userInfo.back")}
      </Link>

      <section className={cardClass}>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-bold">{user.fullNameLatin}</h1>
          {!isMe && (
            <button
              type="button"
              className={user.isBlocked ? button.success : button.danger}
              onClick={() => setConfirmBlock(true)}
            >
              {user.isBlocked ? t("settings.unblock") : t("settings.block")}
            </button>
          )}
        </div>
        <ProfileDetails user={user} />
      </section>

      <section className={cardClass} aria-labelledby="user-accounts-heading">
        <h2 id="user-accounts-heading" className="mb-4 text-xl font-semibold">
          {t("admin.userInfo.accounts")}
        </h2>
        {isMe && (
          <p className="mb-3 text-sm text-gray-600 dark:text-gray-300">
            {t("admin.userInfo.ownAccountsNote")}
          </p>
        )}
        {accounts.isLoading ? (
          <LoadingState />
        ) : accounts.error ? (
          <ErrorState
            error={accounts.error}
            onRetry={() => accounts.refetch()}
          />
        ) : !accounts.data?.length ? (
          <EmptyState message={t("admin.userInfo.noAccounts")} />
        ) : (
          <ul className="divide-y divide-gray-100 dark:divide-gray-800">
            {accounts.data.map((account) => (
              <li
                key={account.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3"
              >
                <div>
                  <p className="font-semibold">
                    {account.name}{" "}
                    <Badge tone={accountStatusTone[account.status] ?? "gray"}>
                      {t(`accountStatus.${account.status}`)}
                    </Badge>
                  </p>
                  <p className="font-mono text-sm text-gray-600 dark:text-gray-400">
                    {formatIban(account.accountNumber)}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="mr-2 font-bold tabular-nums">
                    {formatMoney(
                      account.balance,
                      account.currency,
                      i18n.language,
                    )}
                  </span>
                  {account.status !== AccountStatus.CLOSED && (
                    <>
                      <button
                        type="button"
                        className={button.secondary}
                        disabled={setStatus.isPending}
                        onClick={() => toggleFrozen(account)}
                      >
                        {account.status === AccountStatus.FROZEN
                          ? t("admin.userInfo.unfreeze")
                          : t("admin.userInfo.freeze")}
                      </button>
                      {!isMe && (
                        <button
                          type="button"
                          className={button.primary}
                          disabled={account.status !== AccountStatus.ACTIVE}
                          onClick={() => setDepositTo(account)}
                        >
                          {t("admin.userInfo.deposit")}
                        </button>
                      )}
                    </>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {confirmBlock && (
        <ConfirmationModal
          title={user.isBlocked ? "settings.unblock" : "settings.block"}
          message={
            user.isBlocked
              ? "admin.userInfo.unblockMessage"
              : "admin.userInfo.blockMessage"
          }
          messageValues={{ username: user.username }}
          tone={user.isBlocked ? "primary" : "danger"}
          onConfirm={toggleBlocked}
          onClose={() => setConfirmBlock(false)}
        />
      )}
      {depositTo && (
        <DepositModal account={depositTo} onClose={() => setDepositTo(null)} />
      )}
    </div>
  );
}
