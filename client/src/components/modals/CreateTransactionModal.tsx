import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { useAllAccounts } from "../../hooks/useAccountHooks";
import { usePublicConfig } from "../../hooks/useConfig";
import { useCreateTransfer } from "../../hooks/useTransactionHooks";
import { toast } from "../../toastStore";
import { AccountStatus, TransactionStatus } from "../../types/enums";
import { formatIban, isValidIban, normalizeIban } from "../../utility/iban";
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

type TransferMode = "external" | "internal";

interface FormValues {
  fromAccountNumber: string;
  toAccountNumber: string;
  amount: string;
  title: string;
  description: string;
}

export const CreateTransactionModal = ({
  onClose,
}: {
  onClose: () => void;
}) => {
  const { t, i18n } = useTranslation();
  const { data: accounts = [] } = useAllAccounts();
  const { data: config } = usePublicConfig();
  const transfer = useCreateTransfer();
  const [mode, setMode] = useState<TransferMode>("external");
  // One key per opened form: a double click or a retry after a timeout is
  // recognised by the API as the same transfer and never sent twice.
  const [idempotencyKey] = useState(newIdempotencyKey);

  const {
    register,
    handleSubmit,
    control,
    setValue,
    clearErrors,
    formState: { errors },
  } = useForm<FormValues>({
    defaultValues: {
      fromAccountNumber: "",
      toAccountNumber: "",
      amount: "",
      title: "",
      description: "",
    },
  });

  const fromAccountNumber = useWatch({ control, name: "fromAccountNumber" });
  const amount = useWatch({ control, name: "amount" });
  const activeAccounts = accounts.filter(
    (a) => a.status === AccountStatus.ACTIVE,
  );
  const source = activeAccounts.find(
    (a) => a.accountNumber === fromAccountNumber,
  );
  const internalTargets = activeAccounts.filter(
    (a) =>
      a.accountNumber !== source?.accountNumber &&
      (!source || a.currency === source.currency),
  );
  const amountCents = parseAmount(amount, i18n.language);
  const needsApproval =
    config &&
    amountCents !== null &&
    amountCents >= config.largeTransferThresholdCents;
  const money = (cents: number, currency: string) =>
    formatMoney(cents, currency, i18n.language);

  const switchMode = (next: TransferMode) => {
    setMode(next);
    setValue("toAccountNumber", "");
    clearErrors("toAccountNumber");
  };

  const onSubmit = (data: FormValues) => {
    const cents = parseAmount(data.amount, i18n.language);
    if (cents === null) return;
    transfer.mutate(
      {
        idempotencyKey,
        input: {
          fromAccountNumber: data.fromAccountNumber,
          toAccountNumber: normalizeIban(data.toAccountNumber),
          amount: centsToDecimal(cents),
          title: data.title.trim(),
          ...(data.description.trim()
            ? { description: data.description.trim() }
            : {}),
        },
      },
      {
        onSuccess: (tx) => {
          toast.success(
            tx.status === TransactionStatus.PENDING
              ? "toasts.transferPending"
              : "toasts.transferCompleted",
          );
          onClose();
        },
      },
    );
  };

  // Native radio buttons styled as a segmented control: arrow keys and
  // screen readers ("1 of 2, selected") work without extra code.
  const modeOption = (value: TransferMode, label: string) => (
    <label className="flex-1 cursor-pointer">
      <input
        type="radio"
        name="transfer-mode"
        value={value}
        checked={mode === value}
        onChange={() => switchMode(value)}
        className="peer sr-only"
      />
      <span className="block rounded-md px-3 py-2 text-center text-sm font-medium text-gray-600 transition-colors hover:text-gray-900 peer-checked:bg-white peer-checked:text-gray-900 peer-checked:shadow peer-focus-visible:ring-2 peer-focus-visible:ring-blue-500 dark:text-gray-300 dark:hover:text-white dark:peer-checked:bg-gray-700 dark:peer-checked:text-white">
        {label}
      </span>
    </label>
  );

  return (
    <Modal
      title={t("modals.transaction.title")}
      onClose={onClose}
      size="lg"
      busy={transfer.isPending}
    >
      <fieldset className="mb-5">
        <legend className="sr-only">{t("modals.transaction.mode")}</legend>
        <div className="flex gap-1 rounded-lg bg-gray-100 p-1 dark:bg-gray-800">
          {modeOption("external", t("modals.transaction.otherUser"))}
          {modeOption("internal", t("modals.transaction.myAccounts"))}
        </div>
      </fieldset>

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        <Field
          label={t("modals.transaction.from")}
          required
          error={
            errors.fromAccountNumber?.message &&
            t(errors.fromAccountNumber.message)
          }
          hint={
            source
              ? t("modals.transaction.available", {
                  amount: money(source.balance, source.currency),
                })
              : undefined
          }
        >
          <select
            {...register("fromAccountNumber", {
              required: "errors.transactions.fromAccountRequired",
            })}
            className={inputClass}
          >
            <option value="">{t("common.select")}</option>
            {activeAccounts.map((account) => (
              <option key={account.id} value={account.accountNumber}>
                {account.name} · {money(account.balance, account.currency)}
              </option>
            ))}
          </select>
        </Field>

        <Field
          label={t("modals.transaction.to")}
          required
          error={
            errors.toAccountNumber?.message && t(errors.toAccountNumber.message)
          }
        >
          {mode === "internal" ? (
            <select
              {...register("toAccountNumber", {
                required: "errors.transactions.toAccountRequired",
              })}
              className={inputClass}
            >
              <option value="">{t("common.select")}</option>
              {internalTargets.map((account) => (
                <option key={account.id} value={account.accountNumber}>
                  {account.name} ({formatIban(account.accountNumber)})
                </option>
              ))}
            </select>
          ) : (
            <input
              {...register("toAccountNumber", {
                required: "errors.transactions.toAccountRequired",
                validate: (value, values) => {
                  if (!isValidIban(value))
                    return "errors.transactions.invalidIban";
                  if (normalizeIban(value) === values.fromAccountNumber) {
                    return "errors.transactions.transferToSameAccountImpossible";
                  }
                  return true;
                },
                onBlur: (event) => {
                  if (isValidIban(event.target.value)) {
                    setValue("toAccountNumber", formatIban(event.target.value));
                  }
                },
              })}
              placeholder={t("modals.transaction.ibanPlaceholder")}
              autoComplete="off"
              spellCheck={false}
              className={`${inputClass} font-mono uppercase`}
            />
          )}
        </Field>

        <Field
          label={`${t("modals.transaction.amount")}${source ? ` (${source.currency})` : ""}`}
          required
          error={errors.amount?.message && t(errors.amount.message)}
          // Says back what will be sent, in the user's own notation, so a
          // misread amount is caught before it is submitted.
          hint={
            source && amountCents !== null
              ? t("modals.transaction.amountPreview", {
                  amount: money(amountCents, source.currency),
                })
              : undefined
          }
        >
          <input
            {...register("amount", {
              validate: (value) => {
                const cents = parseAmount(value, i18n.language);
                if (cents === null) return "errors.transactions.amountInvalid";
                if (source && cents > source.balance) {
                  return "errors.transactions.insufficientBalance";
                }
                return true;
              },
            })}
            inputMode="decimal"
            placeholder={amountPlaceholder(i18n.language)}
            autoComplete="off"
            className={inputClass}
          />
        </Field>

        {needsApproval && config && (
          <p className="rounded-md bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-100">
            {t("modals.transaction.largeTransferNote", {
              amount: money(
                config.largeTransferThresholdCents,
                source?.currency ?? "EUR",
              ),
            })}
          </p>
        )}

        <Field
          label={t("modals.transaction.titleField")}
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

        <Field
          label={`${t("modals.transaction.descriptionField")} (${t("common.optional")})`}
          error={errors.description?.message && t(errors.description.message)}
        >
          <textarea
            {...register("description", {
              maxLength: {
                value: 500,
                message: "errors.transactions.descriptionTooLong",
              },
            })}
            rows={2}
            className={inputClass}
          />
        </Field>

        <FormError error={transfer.error} />

        <div className="flex justify-end gap-3 pt-2">
          <button
            type="button"
            onClick={onClose}
            disabled={transfer.isPending}
            className={button.secondary}
          >
            {t("common.cancel")}
          </button>
          <button
            type="submit"
            disabled={transfer.isPending}
            className={button.primary}
          >
            {transfer.isPending ? t("common.processing") : t("common.submit")}
          </button>
        </div>
      </form>
    </Modal>
  );
};
