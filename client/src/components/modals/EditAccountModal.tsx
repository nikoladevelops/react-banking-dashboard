import { useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { useRenameAccount } from "../../hooks/useAccountHooks";
import { toast } from "../../toastStore";
import type { Account } from "../../types/api";
import { Field } from "../ui/Field";
import { Modal } from "../ui/Modal";
import { FormError } from "../ui/States";
import { button, inputClass } from "../ui/styles";

/** Customers may only rename accounts: status and balance are the bank's business. */
export const EditAccountModal = ({
  account,
  onClose,
}: {
  account: Account;
  onClose: () => void;
}) => {
  const { t } = useTranslation();
  const rename = useRenameAccount();
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<{ name: string }>({ defaultValues: { name: account.name } });

  const onSubmit = ({ name }: { name: string }) =>
    rename.mutate(
      { id: account.id, name },
      {
        onSuccess: () => {
          toast.success("toasts.accountRenamed");
          onClose();
        },
      },
    );

  return (
    <Modal
      title={t("modals.editAccount.title")}
      onClose={onClose}
      busy={rename.isPending}
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        <Field
          label={t("modals.editAccount.name")}
          required
          error={errors.name?.message && t(errors.name.message)}
        >
          <input
            {...register("name", {
              validate: (value) =>
                (value.trim().length > 0 && value.trim().length <= 50) ||
                "errors.accounts.nameRequired",
            })}
            maxLength={50}
            className={inputClass}
          />
        </Field>
        <FormError error={rename.error} />
        <div className="flex justify-end gap-3 pt-2">
          <button
            type="button"
            onClick={onClose}
            disabled={rename.isPending}
            className={button.secondary}
          >
            {t("common.cancel")}
          </button>
          <button
            type="submit"
            disabled={rename.isPending}
            className={button.primary}
          >
            {rename.isPending
              ? t("common.saving")
              : t("modals.editAccount.submit")}
          </button>
        </div>
      </form>
    </Modal>
  );
};
