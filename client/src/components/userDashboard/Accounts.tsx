import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useAccounts, useCloseAccount } from "../../hooks/useAccountHooks";
import { toast } from "../../toastStore";
import type { Account } from "../../types/api";
import { AccountStatus } from "../../types/enums";
import { formatIban } from "../../utility/iban";
import { formatMoney } from "../../utility/money";
import { ConfirmationModal } from "../modals/ConfirmationModal";
import { CreateAccountModal } from "../modals/CreateAccountModal";
import { EditAccountModal } from "../modals/EditAccountModal";
import { Badge } from "../ui/Badge";
import { accountStatusTone } from "../ui/badgeTones";
import { CopyButton } from "../ui/CopyButton";
import { Modal } from "../ui/Modal";
import { lastPage } from "../../utility/paging";
import { Pagination } from "../ui/Pagination";
import { EmptyState, ErrorState, LoadingState } from "../ui/States";
import { button, cardClass } from "../ui/styles";

const PAGE_SIZE = 4;

type Dialog =
  | { kind: "create" }
  | { kind: "rename"; account: Account }
  | { kind: "close"; account: Account }
  | null;

/** Why the owner cannot close this account yet (the API enforces the same rules). */
function closeBlockedBy(account: Account): string | null {
  if (account.balance !== 0) return "errors.accounts.cannotDeleteNonZero";
  if (account.pendingTransfers > 0)
    return "errors.accounts.hasPendingTransfers";
  return null;
}

export const Accounts = () => {
  const { t, i18n } = useTranslation();
  const [page, setPage] = useState(0);
  const [dialog, setDialog] = useState<Dialog>(null);
  const { data, isLoading, error, refetch } = useAccounts(
    PAGE_SIZE,
    page * PAGE_SIZE,
  );
  const closeAccount = useCloseAccount();
  const accounts = data?.items ?? [];
  const closeDialog = () => setDialog(null);

  // Closing the only account on the last page leaves that page empty: step
  // back to the new last page.
  if (data && page > lastPage(data.total, PAGE_SIZE)) {
    setPage(lastPage(data.total, PAGE_SIZE));
  }

  const confirmClose = async (account: Account) => {
    await closeAccount.mutateAsync(account.id);
    toast.success("toasts.accountClosed");
  };
  const closeBlockedReason =
    dialog?.kind === "close" ? closeBlockedBy(dialog.account) : null;

  return (
    <section className="w-full" aria-labelledby="accounts-heading">
      <div className="mb-4 flex items-center justify-between">
        <h2
          id="accounts-heading"
          className="text-2xl font-bold text-gray-800 dark:text-white"
        >
          {t("dashboard.accounts.title")}
        </h2>
        <button
          type="button"
          onClick={() => setDialog({ kind: "create" })}
          className={button.primary}
        >
          + {t("dashboard.accounts.newAccount")}
        </button>
      </div>

      {isLoading ? (
        <LoadingState />
      ) : error ? (
        <ErrorState error={error} onRetry={() => refetch()} />
      ) : accounts.length === 0 ? (
        <EmptyState message={t("dashboard.accounts.empty")} />
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2">
          {accounts.map((account) => (
            <li key={account.id} className={cardClass}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="truncate text-lg font-semibold dark:text-white">
                    {account.name}
                  </h3>
                  <p className="text-sm text-gray-500 dark:text-gray-400">
                    {t(`accountTypes.${account.type}`)}
                  </p>
                </div>
                <Badge tone={accountStatusTone[account.status] ?? "gray"}>
                  {t(`accountStatus.${account.status}`)}
                </Badge>
              </div>

              <p className="mt-4 text-2xl font-bold tabular-nums text-gray-900 dark:text-white">
                {formatMoney(account.balance, account.currency, i18n.language)}
              </p>

              <div className="mt-2 flex items-center gap-1 text-sm text-gray-600 dark:text-gray-300">
                <span className="sr-only">
                  {t("dashboard.accounts.accountNumber")}
                </span>
                <span className="font-mono">
                  {formatIban(account.accountNumber)}
                </span>
                <CopyButton
                  value={account.accountNumber}
                  label={t("dashboard.accounts.copyIban")}
                />
              </div>

              {account.status === AccountStatus.FROZEN && (
                <p className="mt-2 text-xs text-blue-800 dark:text-blue-200">
                  {t("dashboard.accounts.frozenNotice")}
                </p>
              )}
              {account.pendingTransfers > 0 && (
                <p className="mt-2 text-xs text-amber-800 dark:text-amber-200">
                  {t("dashboard.accounts.pendingNotice", {
                    count: account.pendingTransfers,
                  })}
                </p>
              )}

              <div className="mt-4 flex justify-end gap-1 border-t border-gray-100 pt-3 dark:border-gray-800">
                <button
                  type="button"
                  className={button.ghost}
                  onClick={() => setDialog({ kind: "rename", account })}
                >
                  {t("dashboard.accounts.rename")}
                </button>
                <button
                  type="button"
                  className={button.ghostDanger}
                  // Not disabled: a disabled button cannot be focused or
                  // tapped, so it could never say why. This one explains.
                  onClick={() => setDialog({ kind: "close", account })}
                >
                  {t("dashboard.accounts.close")}
                </button>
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

      {dialog?.kind === "create" && (
        <CreateAccountModal onClose={closeDialog} />
      )}
      {dialog?.kind === "rename" && (
        <EditAccountModal account={dialog.account} onClose={closeDialog} />
      )}
      {dialog?.kind === "close" && closeBlockedReason && (
        <Modal
          title={t("modals.closeAccount.title")}
          onClose={closeDialog}
          size="sm"
        >
          <p className="mb-6 text-gray-600 dark:text-gray-300">
            {t(closeBlockedReason)}
          </p>
          <div className="flex justify-end">
            <button
              type="button"
              onClick={closeDialog}
              className={button.primary}
            >
              {t("common.ok")}
            </button>
          </div>
        </Modal>
      )}
      {dialog?.kind === "close" && !closeBlockedReason && (
        <ConfirmationModal
          title="modals.closeAccount.title"
          message="modals.closeAccount.message"
          confirmLabel="modals.closeAccount.confirm"
          onConfirm={() => confirmClose(dialog.account)}
          onClose={closeDialog}
        />
      )}
    </section>
  );
};
