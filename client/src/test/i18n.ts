import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import bg from "../../public/locales/bg/translation.json";
import en from "../../public/locales/en/translation.json";

/** Real strings, loaded synchronously: tests read what users read. */
i18n.use(initReactI18next).init({
  lng: "en",
  fallbackLng: "en",
  supportedLngs: ["en", "bg"],
  nonExplicitSupportedLngs: true,
  resources: { en: { translation: en }, bg: { translation: bg } },
  interpolation: { escapeValue: false },
});

export default i18n;
