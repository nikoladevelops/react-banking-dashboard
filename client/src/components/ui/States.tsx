import { useTranslation } from "react-i18next";
import { errorMessageKey } from "../../api/errors";
import { button } from "./styles";

export function LoadingState() {
  const { t } = useTranslation();
  return (
    <div
      className="flex h-32 items-center justify-center text-gray-500 dark:text-gray-400"
      aria-busy="true"
    >
      {t("common.loading")}
    </div>
  );
}

export function ErrorState({
  error,
  onRetry,
}: {
  error: unknown;
  onRetry?: () => void;
}) {
  const { t } = useTranslation();
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center gap-3 rounded-lg border border-red-200 bg-red-50 p-4 text-red-800 dark:border-red-900 dark:bg-red-950 dark:text-red-200"
    >
      <span>{t(errorMessageKey(error))}</span>
      {onRetry && (
        <button type="button" className={button.ghost} onClick={onRetry}>
          {t("common.retry")}
        </button>
      )}
    </div>
  );
}

export function EmptyState({ message }: { message: string }) {
  return (
    <p className="rounded-lg border border-dashed border-gray-300 p-6 text-center text-gray-500 dark:border-gray-700 dark:text-gray-400">
      {message}
    </p>
  );
}

/** Error returned by a form submit (translated server error). */
export function FormError({ error }: { error: unknown }) {
  const { t } = useTranslation();
  if (!error) return null;
  return (
    <p
      role="alert"
      className="text-sm font-semibold text-red-600 dark:text-red-400"
    >
      {t(errorMessageKey(error))}
    </p>
  );
}
