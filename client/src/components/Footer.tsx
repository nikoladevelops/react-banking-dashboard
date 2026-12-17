import { useTranslation } from "react-i18next";

export default function Footer() {
  const { t } = useTranslation();

  return (
    <footer className="bg-gray-900 text-gray-300 dark:bg-custom-dark dark:text-gray-300">
      <div className="mx-auto max-w-7xl px-6 py-12">
        <div className="flex flex-col items-start justify-between gap-6 md:flex-row">
          <div>
            <div className="text-2xl font-bold text-white">
              {t("footer.title")}
            </div>
            <p className="mt-2 max-w-xs text-sm">{t("footer.description")}</p>
          </div>
          <div className="flex gap-8">
            <div>
              <h4 className="font-semibold">{t("footer.product.title")}</h4>
              <ul className="mt-3 space-y-2 text-sm text-gray-400">
                <li>{t("footer.product.accounts")}</li>
                <li>{t("footer.product.pricing")}</li>
                <li>{t("footer.product.security")}</li>
              </ul>
            </div>
            <div>
              <h4 className="font-semibold">{t("footer.company.title")}</h4>
              <ul className="mt-3 space-y-2 text-sm text-gray-400">
                <li>{t("footer.company.about")}</li>
                <li>{t("footer.company.careers")}</li>
                <li>{t("footer.company.blog")}</li>
              </ul>
            </div>
          </div>
        </div>
        <div className="mt-8 flex flex-col justify-between border-t border-gray-800 pt-6 text-sm text-gray-500 md:flex-row dark:border-white/10 dark:text-gray-400">
          <div>
            © {new Date().getFullYear()} {t("footer.title")} -{" "}
            {t("footer.rights")}
          </div>
          <div className="mt-3 md:mt-0">{t("footer.built")}</div>
        </div>
      </div>
    </footer>
  );
}
