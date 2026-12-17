import { useState } from "react";
import { useForm, type RegisterOptions } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { Link, useLocation } from "react-router";
import api from "../api/axiosInstance";
import { fieldErrorsOf } from "../api/errors";
import { Field } from "../components/ui/Field";
import { FormError } from "../components/ui/States";
import { button, inputClass } from "../components/ui/styles";
import type { ApiResponse, SessionUser } from "../types/api";
import { useUserStore } from "../userStore";
import {
  CYRILLIC_NAME_REGEX,
  EGN_REGEX,
  EMAIL_REGEX,
  IDENTITY_DOC_REGEX,
  LATIN_NAME_REGEX,
  PHONE_REGEX,
  USERNAME_REGEX,
  validatePassword,
} from "../utility/validation";

interface RegisterForm {
  username: string;
  password: string;
  confirmPassword: string;
  egn: string;
  identityDoc: string;
  fullNameCyrillic: string;
  fullNameLatin: string;
  email: string;
  phone: string;
  address: string;
}

const required = "errors.auth.required";

const rules: { [K in keyof RegisterForm]: RegisterOptions<RegisterForm, K> } = {
  username: {
    required,
    pattern: { value: USERNAME_REGEX, message: "errors.auth.usernameInvalid" },
  },
  password: { required, validate: validatePassword },
  confirmPassword: {
    required,
    validate: (value, values) =>
      value === values.password || "errors.auth.passwordsDoNotMatch",
  },
  egn: {
    required,
    pattern: { value: EGN_REGEX, message: "errors.auth.egnInvalid" },
  },
  identityDoc: {
    validate: (value) =>
      !value.trim() ||
      IDENTITY_DOC_REGEX.test(value.trim().toUpperCase()) ||
      "errors.auth.identityDocInvalid",
  },
  fullNameCyrillic: {
    required,
    validate: (value) =>
      CYRILLIC_NAME_REGEX.test(value.trim()) ||
      "errors.auth.nameCyrillicInvalid",
  },
  fullNameLatin: {
    required,
    validate: (value) =>
      LATIN_NAME_REGEX.test(value.trim()) || "errors.auth.nameLatinInvalid",
  },
  email: {
    required,
    pattern: { value: EMAIL_REGEX, message: "errors.auth.emailInvalid" },
  },
  phone: {
    required,
    pattern: { value: PHONE_REGEX, message: "errors.auth.phoneInvalid" },
  },
  address: {
    required,
    validate: (value) =>
      (value.trim().length >= 5 && value.trim().length <= 200) ||
      "errors.auth.addressInvalid",
  },
};

export default function Register() {
  const { t } = useTranslation();
  const setUser = useUserStore((state) => state.setUser);
  const [error, setError] = useState<unknown>(null);
  // Arriving from the home page's "Open an account" box.
  const prefilledEmail =
    (useLocation().state as { email?: string } | null)?.email ?? "";
  const {
    register,
    handleSubmit,
    setError: setFieldError,
    formState: { errors, isSubmitting },
  } = useForm<RegisterForm>({
    mode: "onBlur",
    defaultValues: { email: prefilledEmail },
  });

  // Messages are translation keys, translated while rendering, so switching
  // language re-translates visible errors without re-validating.
  const field = (
    name: keyof RegisterForm,
    label: string,
    extra: object = {},
  ) => (
    <Field
      label={t(label)}
      required={name !== "identityDoc"}
      error={errors[name]?.message && t(errors[name].message)}
      hint={name === "password" ? t("reg-form.passwordHint") : undefined}
    >
      <input
        {...register(name, rules[name])}
        className={inputClass}
        {...extra}
      />
    </Field>
  );

  const onSubmit = async (data: RegisterForm) => {
    setError(null);
    try {
      const res = await api.post<ApiResponse<SessionUser>>("/auth/register", {
        ...data,
        identityDoc: data.identityDoc.trim().toUpperCase() || undefined,
      });
      setUser(res.data.data ?? null);
    } catch (err) {
      const fieldErrors = fieldErrorsOf(err).filter(
        ({ field }) => field in rules,
      );
      for (const { field, key } of fieldErrors) {
        setFieldError(field as keyof RegisterForm, { message: key });
      }
      if (fieldErrors.length === 0) setError(err);
    }
  };

  return (
    <div className="flex items-center justify-center p-4 py-12">
      <form
        onSubmit={handleSubmit(onSubmit)}
        noValidate
        className="flex w-full max-w-xl flex-col gap-4 rounded-xl bg-white p-6 shadow-md dark:bg-custom-dark"
      >
        <h1 className="mb-2 text-center text-2xl font-bold">
          {t("reg-form.register")}
        </h1>

        {field("username", "reg-form.username", { autoComplete: "username" })}
        <div className="grid gap-4 sm:grid-cols-2">
          {field("password", "reg-form.password", {
            type: "password",
            autoComplete: "new-password",
          })}
          {field("confirmPassword", "reg-form.confirmPassword", {
            type: "password",
            autoComplete: "new-password",
          })}
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          {field("egn", "reg-form.egn", {
            inputMode: "numeric",
            maxLength: 10,
          })}
          {field("identityDoc", "reg-form.identityDoc", {
            className: `${inputClass} uppercase`,
          })}
        </div>
        {field("fullNameCyrillic", "reg-form.fullNameCyrillic")}
        {field("fullNameLatin", "reg-form.fullNameLatin", {
          autoComplete: "name",
        })}
        <div className="grid gap-4 sm:grid-cols-2">
          {field("email", "reg-form.email", {
            type: "email",
            autoComplete: "email",
          })}
          {field("phone", "reg-form.phone", {
            type: "tel",
            autoComplete: "tel",
          })}
        </div>
        {field("address", "reg-form.address", {
          autoComplete: "street-address",
        })}

        <FormError error={error} />

        <button
          type="submit"
          disabled={isSubmitting}
          className={`${button.primary} mt-2`}
        >
          {isSubmitting ? t("common.processing") : t("reg-form.register")}
        </button>

        <p className="text-center text-sm text-gray-600 dark:text-gray-300">
          {t("reg-form.haveAccount")}{" "}
          <Link
            to="/login"
            className="font-medium text-blue-700 hover:underline dark:text-blue-300"
          >
            {t("reg-form.loginLink")}
          </Link>
        </p>
      </form>
    </div>
  );
}
