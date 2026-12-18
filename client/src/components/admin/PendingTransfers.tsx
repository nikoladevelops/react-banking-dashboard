import { useState } from "react";
import { useTranslation } from "react-i18next";
import { errorMessageKey } from "../../api/errors";
import {
  useApproveTransfer,
  usePendingTransfers,
} from "../../hooks/useAdminHooks";
import { toast } from "../../toastStore";
import { formatDateTime } from "../../utility/format";
import { formatIban } from "../../utility/iban";
import { formatMoney } from "../../utility/money";
import { RejectTransferModal } from "../modals/RejectTransferModal";
import { lastPage } from "../../utility/paging";
import { Pagination } from "../ui/Pagination";
import { EmptyState, ErrorState, LoadingState } from "../ui/States";
import { button } from "../ui/styles";

const PAGE_SIZE = 5;

/**
 * Four-eyes rule: large transfers wait here. The money has already left the
 * sender (so it cannot be spent twice) and reaches the recipient on approval,
 * or goes back to the sender on rejection.
 */
export function PendingTransfers() {
  const { t, i18n } = useTranslation();
  const [page, setPage] = useState(0);
  const [rejecting, setRejecting] = useState<string | null>(null);
  const { data, isLoading, error, refetch } = usePendingTransfers(
    PAGE_SIZE,
    page * PAGE_SIZE,
  );
  const approve = useApproveTransfer();
  const transfers = data?.items ?? [];

  // Reviewing the last transfer on the last page (here or by another admin)
  // would otherwise leave an empty page that says "Nothing to review" while
  // earlier pages still have transfers waiting.
  if (data && page > lastPage(data.total, PAGE_SIZE)) {
    setPage(lastPage(data.total, PAGE_SIZE));
  }

  const onApprove = (id: string) =>
    approve.mutate(id, {
      onSuccess: () => toast.success("toasts.transferApproved"),
      onError: (err) => toast.error(errorMessageKey(err)),
    });

  if (isLoading) return <LoadingState />;
  if (error) return <ErrorState error={error} onRetry={() => refetch()} />;
  if (!data || data.total === 0)
    return <EmptyState message={t("admin.pending.empty")} />;

  return (
    <>
      <ul className="divide-y divide-gray-100 rounded-xl border border-gray-200 bg-white dark:divide-gray-800 dark:border-gray-700 dark:bg-custom-dark">
        {transfers.map((tx) => (
          <li
            key={tx.id}
            className="flex flex-wrap items-center justify-between gap-4 p-4"
          >
            <div className="min-w-0">
              <p className="text-lg font-bold tabular-nums">
                {formatMoney(tx.amount, tx.currency, i18n.language)}
              </p>
              <p className="font-semibold">{tx.title}</p>
              <p className="font-mono text-sm text-gray-600 dark:text-gray-400">
                {formatIban(tx.fromAccountNumber ?? "")} →{" "}
                {formatIban(tx.toAccountNumber)}
              </p>
              <p className="text-xs text-gray-500 dark:text-gray-400">
                {t("admin.pending.requested")}{" "}
                {formatDateTime(tx.createdAt, i18n.language)}
              </p>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                className={button.success}
                disabled={approve.isPending}
                onClick={() => onApprove(tx.id)}
              >
                {t("admin.pending.approve")}
              </button>
              <button
                type="button"
                className={button.secondary}
                onClick={() => setRejecting(tx.id)}
              >
                {t("admin.pending.reject")}
              </button>
            </div>
          </li>
        ))}
      </ul>
      <Pagination
        page={page}
        pageSize={PAGE_SIZE}
        total={data?.total ?? 0}
        onChange={setPage}
      />
      {rejecting && (
        <RejectTransferModal
          transactionId={rejecting}
          onClose={() => setRejecting(null)}
        />
      )}
    </>
  );
}
