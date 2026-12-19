import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { useDepositCash } from "../../hooks/useAdminHooks";
import { toast } from "../../toastStore";
import type { Account } from "../../types/api";
import { formatIban } from "../../utility/iban";
import { newIdempotencyKey } from "../../utility/idempotency";
import {
  amountPlaceholder,
  centsToDecimal,
  formatMoney,
  parseAmount,
} from "../../utility/money";
import { Field } from "../ui/Field";
import { Modal } from "../ui/Modal";
import { FormError } from "../ui/States";
import { button, inputClass } from "../ui/styles";

interface FormValues {
  amount: string;
  title: string;
}

/** Admin only: the one way money enters the bank, always recorded as a transaction. */
export const DepositModal = ({
  account,
  onClose,
}: {
  account: Account;
  onClose: () => void;
}) => {
  const { t, i18n } = useTranslation();
  const deposit = useDepositCash();
  // One key per opened form: resubmitting after an error or a timeout can
  // never book the same cash twice.
  const [idempotencyKey] = useState(newIdempotencyKey);
  const {
    register,
    handleSubmit,
    control,
    formState: { errors },
  } = useForm<FormValues>({
    defaultValues: {
      amount: "",
      title: t("modals.deposit.defaultDescription"),
    },
  });

  const amountCents = parseAmount(
    useWatch({ control, name: "amount" }),
    i18n.language,
  );

  const onSubmit = (data: FormValues) => {
    const cents = parseAmount(data.amount, i18n.language);
    if (cents === null) return;
    deposit.mutate(
      {
        id: account.id,
        amount: centsToDecimal(cents),
        title: data.title.trim(),
        idempotencyKey,
      },
      {
        onSuccess: () => {
          toast.success("toasts.depositBooked");
          onClose();
        },
      },
    );
  };

  return (
    <Modal
      title={t("modals.deposit.title")}
      onClose={onClose}
      busy={deposit.isPending}
    >
      <p className="mb-4 font-mono text-sm text-gray-600 dark:text-gray-300">
        {account.name} · {formatIban(account.accountNumber)}
      </p>
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        <Field
          label={`${t("modals.deposit.amount")} (${account.currency})`}
          required
          error={errors.amount?.message && t(errors.amount.message)}
          hint={
            amountCents !== null
              ? t("modals.deposit.amountPreview", {
                  amount: formatMoney(
                    amountCents,
                    account.currency,
                    i18n.language,
                  ),
                })
              : undefined
          }
        >
          <input
            {...register("amount", {
              validate: (value) =>
                parseAmount(value, i18n.language) !== null ||
                "errors.transactions.amountInvalid",
            })}
            inputMode="decimal"
            placeholder={amountPlaceholder(i18n.language)}
            className={inputClass}
          />
        </Field>
        <Field
          label={t("modals.deposit.description")}
          required
          error={errors.title?.message && t(errors.title.message)}
        >
          <input
            {...register("title", {
              validate: (value) =>
                (value.trim().length > 0 && value.trim().length <= 100) ||
                "errors.transactions.titleRequired",
            })}
            maxLength={100}
            className={inputClass}
          />
        </Field>
        <FormError error={deposit.error} />
        <div className="flex justify-end gap-3 pt-2">
          <button
            type="button"
            onClick={onClose}
            disabled={deposit.isPending}
            className={button.secondary}
          >
            {t("common.cancel")}
          </button>
          <button
            type="submit"
            disabled={deposit.isPending}
            className={button.primary}
          >
            {deposit.isPending
              ? t("common.processing")
              : t("modals.deposit.submit")}
          </button>
        </div>
      </form>
    </Modal>
  );
};
