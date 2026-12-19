import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { MobileIcon, LightningIcon, ShieldIcon } from "../components/Icons";

const Mobile = () => {
  const { t } = useTranslation();

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-custom-dark text-gray-800 dark:text-gray-200 px-6 py-16">
      <div className="mx-auto max-w-5xl">
        <header className="text-center">
          <h1 className="text-4xl font-extrabold">{t("mobile.hero.title")}</h1>
          <p className="mt-4 text-lg text-gray-600 dark:text-gray-300">
            {t("mobile.hero.subtitle")}
          </p>
        </header>

        <h2 className="sr-only">{t("mobile.features.title")}</h2>
        <section className="mt-12 grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="rounded-xl border p-6 bg-white dark:bg-custom-dark">
            <div className="flex items-center gap-3">
              <span className="p-2 rounded bg-gray-50 dark:bg-custom-dark">
                <MobileIcon className="text-cyan-500 dark:text-green-400" />
              </span>
              <div>
                <div className="font-semibold">{t("mobile.features.f1")}</div>
              </div>
            </div>
          </div>

          <div className="rounded-xl border p-6 bg-white dark:bg-custom-dark">
            <div className="flex items-center gap-3">
              <span className="p-2 rounded bg-gray-50 dark:bg-custom-dark">
                <LightningIcon className="text-yellow-500 dark:text-green-400" />
              </span>
              <div>
                <div className="font-semibold">{t("mobile.features.f2")}</div>
              </div>
            </div>
          </div>

          <div className="rounded-xl border p-6 bg-white dark:bg-custom-dark">
            <div className="flex items-center gap-3">
              <span className="p-2 rounded bg-gray-50 dark:bg-custom-dark">
                <ShieldIcon className="text-indigo-500 dark:text-green-400" />
              </span>
              <div>
                <div className="font-semibold">{t("mobile.features.f3")}</div>
              </div>
            </div>
          </div>
        </section>

        <section className="mt-12 text-center">
          <p className="text-gray-600 dark:text-gray-300">
            {t("mobile.cta.soon")}
          </p>
          <Link
            to="/register"
            className="mt-4 inline-block rounded-md bg-indigo-600 hover:bg-indigo-700 dark:bg-green-700 dark:hover:bg-green-800 px-5 py-3 text-white hover-themed"
          >
            {t("mobile.cta.open")}
          </Link>
        </section>
      </div>
    </div>
  );
};

export default Mobile;
