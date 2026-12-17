import { useState } from "react";
import { useTranslation } from "react-i18next";

export function CopyButton({ value, label }: { value: string; label: string }) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard unavailable (insecure context): the text is still selectable.
    }
  };

  return (
    <button
      type="button"
      onClick={copy}
      aria-label={label}
      className="rounded px-1.5 py-0.5 text-xs text-blue-700 hover:bg-blue-50 dark:text-blue-300 dark:hover:bg-gray-800"
    >
      {copied ? t("common.copied") : t("common.copy")}
    </button>
  );
}
