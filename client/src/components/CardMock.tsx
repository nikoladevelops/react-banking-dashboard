import { useTranslation } from "react-i18next";

/** A picture of the product, not part of the page: hidden from screen readers. */
export default function CardMock({
  title,
  balance,
}: {
  title: string;
  balance: string;
}) {
  const { t } = useTranslation();
  const fake =
    "rounded-md bg-white/20 px-3 py-2 text-center text-sm dark:bg-custom-dark";

  return (
    <div
      aria-hidden="true"
      className="mx-auto max-w-sm transform rounded-3xl bg-white/10 p-6 shadow-2xl ring-1 ring-white/10 backdrop-blur-md dark:bg-custom-dark dark:text-gray-200"
    >
      <div className="flex items-center justify-between">
        <div>
          <p className="text-sm font-semibold">{title}</p>
          <p className="mt-1 text-xs text-white/80">
            {t("home.card.available")}
          </p>
        </div>
        <div className="text-right">
          <div className="text-xl font-bold">{balance}</div>
          <div className="text-xs text-white/80">{t("home.card.updated")}</div>
        </div>
      </div>

      <div className="mt-6 grid grid-cols-2 gap-3">
        <span className={fake}>{t("home.card.send")}</span>
        <span className={fake}>{t("home.card.deposit")}</span>
      </div>

      <div className="mt-6 rounded-lg bg-gradient-to-r from-white/5 to-white/2 p-3 dark:bg-custom-dark dark:text-gray-200">
        <div className="text-xs text-white/80">{t("home.card.recent")}</div>
        <ul className="mt-2 space-y-2 text-sm">
          <li className="flex justify-between">
            <span>{t("home.card.recent1")}</span>
            <span className="font-medium">{t("home.card.recent1Amount")}</span>
          </li>
          <li className="flex justify-between text-sm text-white/80">
            <span>{t("home.card.recent2")}</span>
            <span>{t("home.card.recent2Amount")}</span>
          </li>
          <li className="flex justify-between text-sm text-white/80">
            <span>{t("home.card.recent3")}</span>
            <span>{t("home.card.recent3Amount")}</span>
          </li>
        </ul>
      </div>
    </div>
  );
}
