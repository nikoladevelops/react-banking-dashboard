import { Link } from "react-router";
import { useTranslation } from "react-i18next";

export default function NotFound() {
  const { t } = useTranslation();

  return (
    <div className="flex min-h-[calc(100vh-200px)] w-full items-center justify-center">
      <div className="text-center">
        <h1 className="text-6xl font-bold text-gray-800 dark:text-gray-100">
          {t("notfound.code")}
        </h1>
        <p className="mt-4 text-2xl text-gray-600 dark:text-gray-400">
          {t("notfound.message")}
        </p>
        <Link
          to="/"
          className="mt-6 inline-block rounded-lg bg-blue-600 px-6 py-3 text-white hover:bg-blue-700"
        >
          {t("notfound.goHome")}
        </Link>
      </div>
    </div>
  );
}
