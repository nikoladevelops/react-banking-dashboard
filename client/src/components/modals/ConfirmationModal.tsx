import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Modal } from "../ui/Modal";
import { FormError } from "../ui/States";
import { button } from "../ui/styles";

interface ConfirmationModalProps {
  /** Translation keys. */
  title: string;
  message: string;
  /** Values for placeholders in the message, such as {{username}}. */
  messageValues?: Record<string, string>;
  confirmLabel?: string;
  tone?: "danger" | "primary";
  onConfirm: () => Promise<unknown>;
  onClose: () => void;
}

export const ConfirmationModal = ({
  title,
  message,
  messageValues,
  confirmLabel = "common.confirm",
  tone = "danger",
  onConfirm,
  onClose,
}: ConfirmationModalProps) => {
  const { t } = useTranslation();
  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const handleConfirm = async () => {
    setError(null);
    setIsPending(true);
    try {
      await onConfirm();
      onClose();
    } catch (err) {
      setError(err);
      setIsPending(false);
    }
  };

  return (
    <Modal title={t(title)} onClose={onClose} size="sm" busy={isPending}>
      <p className="mb-6 text-gray-600 dark:text-gray-300">
        {t(message, messageValues)}
      </p>
      <FormError error={error} />
      <div className="mt-4 flex justify-end gap-3">
        <button
          type="button"
          onClick={onClose}
          disabled={isPending}
          className={button.secondary}
        >
          {t("common.cancel")}
        </button>
        <button
          type="button"
          onClick={handleConfirm}
          disabled={isPending}
          className={tone === "danger" ? button.danger : button.primary}
        >
          {isPending ? t("common.processing") : t(confirmLabel)}
        </button>
      </div>
    </Modal>
  );
};
