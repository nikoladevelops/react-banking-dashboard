import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useAuditLog } from "../../hooks/useAdminHooks";
import { formatDateTime } from "../../utility/format";
import { Pagination } from "../ui/Pagination";
import { EmptyState, ErrorState, LoadingState } from "../ui/States";

const PAGE_SIZE = 10;

export function AuditLog() {
  const { t, i18n } = useTranslation();
  const [page, setPage] = useState(0);
  const { data, isLoading, error, refetch } = useAuditLog(
    PAGE_SIZE,
    page * PAGE_SIZE,
  );
  const entries = data?.items ?? [];

  if (isLoading) return <LoadingState />;
  if (error) return <ErrorState error={error} onRetry={() => refetch()} />;
  if (entries.length === 0)
    return <EmptyState message={t("admin.audit.empty")} />;

  return (
    <>
      <ol className="divide-y divide-gray-100 rounded-xl border border-gray-200 bg-white text-sm dark:divide-gray-800 dark:border-gray-700 dark:bg-custom-dark">
        {entries.map((entry) => (
          <li
            key={entry.id}
            className="flex flex-wrap justify-between gap-2 p-3"
          >
            <span>
              <strong>{entry.actorUsername}</strong>{" "}
              {t(`admin.audit.actions.${entry.action}`, {
                defaultValue: entry.action,
              })}{" "}
              <span className="text-xs text-gray-500 dark:text-gray-400">
                {t(`admin.audit.targets.${entry.targetType}`, {
                  defaultValue: entry.targetType,
                })}{" "}
                <span className="font-mono">{entry.targetId.slice(-6)}</span>
              </span>
            </span>
            <time
              className="text-gray-500 dark:text-gray-400"
              dateTime={entry.createdAt}
            >
              {formatDateTime(entry.createdAt, i18n.language)}
            </time>
          </li>
        ))}
      </ol>
      <Pagination
        page={page}
        pageSize={PAGE_SIZE}
        total={data?.total ?? 0}
        onChange={setPage}
      />
    </>
  );
}
