import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "../../toastStore";

/**
 * Copies `value`. The button keeps a stable name (`label`, such as "Copy
 * IBAN") and a polite live region announces the result, which an aria-label
 * on the button alone would hide from screen readers.
 */
export function CopyButton({ value, label }: { value: string; label: string }) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(timer);
  }, [copied]);

  const copy = async () => {
    try {
      // Missing outside secure contexts (plain http on another machine).
      await navigator.clipboard.writeText(value);
      setCopied(true);
    } catch {
      toast.error("common.copyFailed");
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={copy}
        aria-label={label}
        className="rounded px-1.5 py-0.5 text-xs text-blue-700 hover:bg-blue-50 dark:text-blue-300 dark:hover:bg-gray-800"
      >
        {copied ? t("common.copied") : t("common.copy")}
      </button>
      <span role="status" className="sr-only">
        {copied ? t("common.copied") : ""}
      </span>
    </>
  );
}
