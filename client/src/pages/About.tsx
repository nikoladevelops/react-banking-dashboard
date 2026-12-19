import { useTranslation } from "react-i18next";
import { Link } from "react-router";

const About = () => {
  const { t } = useTranslation();

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-custom-dark text-gray-800 dark:text-gray-200 px-6 py-16">
      <div className="mx-auto max-w-4xl">
        <header className="text-center">
          <h1 className="text-4xl font-extrabold">{t("about.hero.title")}</h1>
          <p className="mt-4 text-lg text-gray-600 dark:text-gray-300">
            {t("about.hero.subtitle")}
          </p>
        </header>

        <section className="mt-12 grid grid-cols-1 md:grid-cols-2 gap-8">
          <div>
            <h2 className="text-2xl font-bold">{t("about.mission.title")}</h2>
            <p className="mt-3 text-gray-600 dark:text-gray-300">
              {t("about.mission.content")}
            </p>
          </div>

          <div>
            <h2 className="text-2xl font-bold">{t("about.values.title")}</h2>
            <ul className="mt-3 space-y-2 text-gray-600 dark:text-gray-300">
              <li>• {t("about.values.v1")}</li>
              <li>• {t("about.values.v2")}</li>
              <li>• {t("about.values.v3")}</li>
            </ul>
          </div>
        </section>

        <section className="mt-8">
          <h2 className="text-2xl font-semibold">{t("about.why.title")}</h2>
          <ul className="mt-3 space-y-2 text-gray-600 dark:text-gray-300">
            <li>• {t("about.why.p1")}</li>
            <li>• {t("about.why.p2")}</li>
            <li>• {t("about.why.p3")}</li>
          </ul>
        </section>

        <section className="mt-12">
          <h2 className="text-2xl font-semibold">{t("about.team.title")}</h2>
          <p className="mt-3 text-gray-600 dark:text-gray-300">
            {t("about.team.content")}
          </p>

          <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            <div className="rounded-lg border p-4 bg-white dark:bg-custom-dark">
              <div className="font-semibold">
                {t("about.teamMembers.member1.name")}
              </div>
              <div className="text-sm text-gray-600 dark:text-gray-300">
                {t("about.teamMembers.member1.role")}
              </div>
              <p className="mt-2 text-sm text-gray-600 dark:text-gray-300">
                {t("about.teamMembers.member1.bio")}
              </p>
            </div>

            <div className="rounded-lg border p-4 bg-white dark:bg-custom-dark">
              <div className="font-semibold">
                {t("about.teamMembers.member2.name")}
              </div>
              <div className="text-sm text-gray-600 dark:text-gray-300">
                {t("about.teamMembers.member2.role")}
              </div>
              <p className="mt-2 text-sm text-gray-600 dark:text-gray-300">
                {t("about.teamMembers.member2.bio")}
              </p>
            </div>

            <div className="rounded-lg border p-4 bg-white dark:bg-custom-dark">
              <div className="font-semibold">
                {t("about.teamMembers.member3.name")}
              </div>
              <div className="text-sm text-gray-600 dark:text-gray-300">
                {t("about.teamMembers.member3.role")}
              </div>
              <p className="mt-2 text-sm text-gray-600 dark:text-gray-300">
                {t("about.teamMembers.member3.bio")}
              </p>
            </div>
          </div>
        </section>

        <section className="mt-12 text-center">
          <h2 className="text-xl font-semibold">{t("about.cta.title")}</h2>
          <Link
            to="/register"
            className="mt-4 inline-block rounded-md bg-indigo-600 hover:bg-indigo-700 dark:bg-green-700 dark:hover:bg-green-800 px-4 py-2 text-white hover-themed transition transform hover:-translate-y-0.5 hover:scale-105"
          >
            {t("about.cta.button")}
          </Link>
        </section>
      </div>
    </div>
  );
};

export default About;
