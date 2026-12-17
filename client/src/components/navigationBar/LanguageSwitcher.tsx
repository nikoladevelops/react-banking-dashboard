import { useTranslation } from "react-i18next";

/**
 * `i18n.language` is whatever the browser reported ("en-US", "bg-BG"...);
 * `resolvedLanguage` is the supported language actually in use ("en", "bg").
 */
export default function LanguageSwitcher() {
  const { i18n } = useTranslation();
  const isBulgarian = i18n.resolvedLanguage === "bg";

  return (
    <div className="flex items-center justify-center transition-colors hover-themed">
      <button
        type="button"
        lang={isBulgarian ? "en" : "bg"}
        onClick={() => i18n.changeLanguage(isBulgarian ? "en" : "bg")}
      >
        {isBulgarian ? "English" : "Български"}
      </button>
    </div>
  );
}
