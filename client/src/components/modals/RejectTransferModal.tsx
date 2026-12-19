import { useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { useRejectTransfer } from "../../hooks/useAdminHooks";
import { toast } from "../../toastStore";
import { Field } from "../ui/Field";
import { Modal } from "../ui/Modal";
import { FormError } from "../ui/States";
import { button, inputClass } from "../ui/styles";

export const RejectTransferModal = ({
  transactionId,
  onClose,
}: {
  transactionId: string;
  onClose: () => void;
}) => {
  const { t } = useTranslation();
  const reject = useRejectTransfer();
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<{ reason: string }>({ defaultValues: { reason: "" } });

  const onSubmit = ({ reason }: { reason: string }) =>
    reject.mutate(
      { id: transactionId, reason: reason.trim() },
      {
        onSuccess: () => {
          toast.success("toasts.transferRejected");
          onClose();
        },
      },
    );

  return (
    <Modal
      title={t("modals.reject.title")}
      onClose={onClose}
      busy={reject.isPending}
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        <p className="text-gray-600 dark:text-gray-300">
          {t("modals.reject.message")}
        </p>
        <Field
          label={t("modals.reject.reason")}
          required
          error={errors.reason?.message && t(errors.reason.message)}
        >
          <textarea
            {...register("reason", {
              validate: (value) =>
                (value.trim().length >= 3 && value.trim().length <= 200) ||
                "errors.transactions.rejectionReasonInvalid",
            })}
            rows={3}
            maxLength={200}
            className={inputClass}
          />
        </Field>
        <FormError error={reject.error} />
        <div className="flex justify-end gap-3 pt-2">
          <button
            type="button"
            onClick={onClose}
            disabled={reject.isPending}
            className={button.secondary}
          >
            {t("common.cancel")}
          </button>
          <button
            type="submit"
            disabled={reject.isPending}
            className={button.danger}
          >
            {reject.isPending
              ? t("common.processing")
              : t("modals.reject.submit")}
          </button>
        </div>
      </form>
    </Modal>
  );
};
