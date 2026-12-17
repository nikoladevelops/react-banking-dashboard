import { useTranslation } from "react-i18next";
import { useToastStore, type ToastTone } from "../../toastStore";

const tones: Record<ToastTone, string> = {
  success:
    "border-green-600 bg-green-50 text-green-900 dark:bg-green-950 dark:text-green-100",
  error:
    "border-red-600 bg-red-50 text-red-900 dark:bg-red-950 dark:text-red-100",
  info: "border-blue-600 bg-blue-50 text-blue-900 dark:bg-blue-950 dark:text-blue-100",
};

export function Toaster() {
  const { t } = useTranslation();
  const toasts = useToastStore((state) => state.toasts);
  const dismiss = useToastStore((state) => state.dismiss);

  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed bottom-4 right-4 z-[60] flex w-80 max-w-[calc(100vw-2rem)] flex-col gap-2"
    >
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className={`pointer-events-auto flex items-start justify-between gap-3 rounded-lg border-l-4 p-3 text-sm shadow-lg ${tones[toast.tone]}`}
        >
          <span>{t(toast.message)}</span>
          <button
            type="button"
            onClick={() => dismiss(toast.id)}
            aria-label={t("common.close")}
            className="leading-none opacity-60 hover:opacity-100"
          >
            ×
          </button>
        </div>
      ))}
    </div>
  );
}
