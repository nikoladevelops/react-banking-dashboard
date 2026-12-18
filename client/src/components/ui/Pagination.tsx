import { useTranslation } from "react-i18next";
import { button } from "./styles";

interface PaginationProps {
  page: number;
  pageSize: number;
  total: number;
  onChange: (page: number) => void;
}

/** `page` is zero-based. Renders nothing when everything fits on one page. */
export function Pagination({
  page,
  pageSize,
  total,
  onChange,
}: PaginationProps) {
  const { t } = useTranslation();
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages <= 1) return null;

  return (
    <nav
      className="mt-6 flex items-center justify-center gap-4"
      aria-label={t("common.pagination")}
    >
      <button
        type="button"
        className={button.secondary}
        onClick={() => onChange(page - 1)}
        disabled={page === 0}
      >
        {t("common.previous")}
      </button>
      <span className="text-sm text-gray-700 dark:text-gray-300">
        {t("common.pageOf", { page: page + 1, pages })}
      </span>
      <button
        type="button"
        className={button.secondary}
        onClick={() => onChange(page + 1)}
        disabled={page + 1 >= pages}
      >
        {t("common.next")}
      </button>
    </nav>
  );
}
