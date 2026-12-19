import { useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { fieldErrorsOf } from "../api/errors";
import { ProfileDetails } from "../components/ProfileDetails";
import { Field } from "../components/ui/Field";
import { ErrorState, FormError, LoadingState } from "../components/ui/States";
import { button, cardClass, inputClass } from "../components/ui/styles";
import { useChangePassword, useUserById } from "../hooks/useUserHooks";
import { toast } from "../toastStore";
import { useUserStore } from "../userStore";
import { validatePassword } from "../utility/validation";

interface PasswordForm {
  currentPassword: string;
  newPassword: string;
  confirmNewPassword: string;
}

function ChangePasswordForm() {
  const { t } = useTranslation();
  const changePassword = useChangePassword();
  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors },
  } = useForm<PasswordForm>({
    defaultValues: {
      currentPassword: "",
      newPassword: "",
      confirmNewPassword: "",
    },
  });

  const onSubmit = (data: PasswordForm) =>
    changePassword.mutate(data, {
      onSuccess: () => {
        reset();
        toast.success("toasts.passwordChanged");
      },
      onError: (err) => {
        for (const { field, key } of fieldErrorsOf(err)) {
          if (field in data)
            setError(field as keyof PasswordForm, { message: key });
        }
      },
    });

  const message = (name: keyof PasswordForm) => {
    const key = errors[name]?.message;
    return key ? t(key) : undefined;
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
      <Field
        label={t("settings.currentPassword")}
        required
        error={message("currentPassword")}
      >
        <input
          type="password"
          autoComplete="current-password"
          {...register("currentPassword", {
            required: "errors.auth.passwordRequired",
          })}
          className={inputClass}
        />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          label={t("settings.newPassword")}
          required
          error={message("newPassword")}
          hint={t("reg-form.passwordHint")}
        >
          <input
            type="password"
            autoComplete="new-password"
            {...register("newPassword", { validate: validatePassword })}
            className={inputClass}
          />
        </Field>
        <Field
          label={t("settings.confirmNewPassword")}
          required
          error={message("confirmNewPassword")}
        >
          <input
            type="password"
            autoComplete="new-password"
            {...register("confirmNewPassword", {
              validate: (value, values) =>
                value === values.newPassword ||
                "errors.auth.passwordsDoNotMatch",
            })}
            className={inputClass}
          />
        </Field>
      </div>
      {fieldErrorsOf(changePassword.error).length === 0 && (
        <FormError error={changePassword.error} />
      )}
      <button
        type="submit"
        disabled={changePassword.isPending}
        className={button.primary}
      >
        {changePassword.isPending
          ? t("common.saving")
          : t("settings.updatePassword")}
      </button>
    </form>
  );
}

export default function Settings() {
  const { t } = useTranslation();
  const user = useUserStore((state) => state.user);
  const { data: profile, isLoading, error, refetch } = useUserById(user?.id);

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 p-4 py-10">
      <h1 className="text-3xl font-bold text-gray-900 dark:text-white">
        {t("settings.title")}
      </h1>

      <section className={cardClass} aria-labelledby="personal-heading">
        <h2 id="personal-heading" className="mb-1 text-xl font-semibold">
          {t("settings.personalData")}
        </h2>
        <p className="mb-4 text-sm text-gray-500 dark:text-gray-400">
          {t("settings.personalDataNote")}
        </p>
        {isLoading ? (
          <LoadingState />
        ) : error ? (
          <ErrorState error={error} onRetry={() => refetch()} />
        ) : profile ? (
          <ProfileDetails user={profile} />
        ) : null}
      </section>

      <section className={cardClass} aria-labelledby="security-heading">
        <h2 id="security-heading" className="mb-4 text-xl font-semibold">
          {t("settings.changePassword")}
        </h2>
        <ChangePasswordForm />
      </section>
    </div>
  );
}
