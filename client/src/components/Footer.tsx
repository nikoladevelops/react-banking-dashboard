import { useTranslation } from "react-i18next";
import { Link } from "react-router";

const linkClass = "hover:text-white hover:underline";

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
            <nav aria-labelledby="footer-product">
              <h2 id="footer-product" className="font-semibold">
                {t("footer.product.title")}
              </h2>
              <ul className="mt-3 space-y-2 text-sm text-gray-400">
                <li>
                  <Link to="/#accounts" className={linkClass}>
                    {t("footer.product.accounts")}
                  </Link>
                </li>
                <li>
                  <Link to="/mobile" className={linkClass}>
                    {t("nav.mobileApp")}
                  </Link>
                </li>
                <li>
                  <Link to="/help" className={linkClass}>
                    {t("nav.help")}
                  </Link>
                </li>
              </ul>
            </nav>
            <nav aria-labelledby="footer-company">
              <h2 id="footer-company" className="font-semibold">
                {t("footer.company.title")}
              </h2>
              <ul className="mt-3 space-y-2 text-sm text-gray-400">
                <li>
                  <Link to="/about" className={linkClass}>
                    {t("footer.company.about")}
                  </Link>
                </li>
                <li>
                  <Link to="/terms" className={linkClass}>
                    {t("footer.company.terms")}
                  </Link>
                </li>
              </ul>
            </nav>
          </div>
        </div>
        <div className="mt-8 border-t border-gray-800 pt-6 text-sm text-gray-400 dark:border-white/10">
          © {new Date().getFullYear()} {t("footer.title")}. {t("footer.rights")}
        </div>
      </div>
    </footer>
  );
}
