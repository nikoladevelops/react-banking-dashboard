import { useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { useCreateAccount } from "../../hooks/useAccountHooks";
import { toast } from "../../toastStore";
import { AccountType, Currency, OPENABLE_CURRENCIES } from "../../types/enums";
import { Field } from "../ui/Field";
import { Modal } from "../ui/Modal";
import { FormError } from "../ui/States";
import { button, inputClass } from "../ui/styles";

interface FormValues {
  name: string;
  type: AccountType;
  currency: Currency;
}

export const CreateAccountModal = ({ onClose }: { onClose: () => void }) => {
  const { t } = useTranslation();
  const createAccount = useCreateAccount();
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<FormValues>({
    defaultValues: {
      name: "",
      type: AccountType.CURRENT,
      currency: Currency.EUR,
    },
  });

  const onSubmit = (data: FormValues) =>
    createAccount.mutate(data, {
      onSuccess: () => {
        toast.success("toasts.accountCreated");
        onClose();
      },
    });

  return (
    <Modal
      title={t("modals.createAccount.title")}
      onClose={onClose}
      busy={createAccount.isPending}
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        <Field
          label={t("modals.createAccount.name")}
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
        <div className="grid grid-cols-2 gap-4">
          <Field label={t("modals.createAccount.type")}>
            <select {...register("type")} className={inputClass}>
              {Object.values(AccountType).map((type) => (
                <option key={type} value={type}>
                  {t(`accountTypes.${type}`)}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t("modals.createAccount.currency")}>
            <select {...register("currency")} className={inputClass}>
              {OPENABLE_CURRENCIES.map((currency) => (
                <option key={currency} value={currency}>
                  {currency}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <FormError error={createAccount.error} />
        <div className="flex justify-end gap-3 pt-2">
          <button
            type="button"
            onClick={onClose}
            disabled={createAccount.isPending}
            className={button.secondary}
          >
            {t("common.cancel")}
          </button>
          <button
            type="submit"
            disabled={createAccount.isPending}
            className={button.primary}
          >
            {createAccount.isPending
              ? t("common.creating")
              : t("modals.createAccount.submit")}
          </button>
        </div>
      </form>
    </Modal>
  );
};
