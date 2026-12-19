import { useState } from "react";
import { useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import api from "../api/axiosInstance";
import { Field } from "../components/ui/Field";
import { FormError } from "../components/ui/States";
import { button, inputClass } from "../components/ui/styles";
import type { ApiResponse, SessionUser } from "../types/api";
import { useUserStore } from "../userStore";

interface LoginForm {
  username: string;
  password: string;
}

const DEMO_USERNAME = import.meta.env.VITE_DEMO_USERNAME;
const DEMO_PASSWORD = import.meta.env.VITE_DEMO_PASSWORD;

export default function Login() {
  const { t } = useTranslation();
  const setUser = useUserStore((state) => state.setUser);
  const [error, setError] = useState<unknown>(null);
  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<LoginForm>({ defaultValues: { username: "", password: "" } });

  const onSubmit = async (data: LoginForm) => {
    setError(null);
    try {
      const res = await api.post<ApiResponse<SessionUser>>("/auth/login", data);
      // The guest-only route sends the user on to where they were going.
      setUser(res.data.data ?? null);
    } catch (err) {
      setError(err);
    }
  };

  return (
    <div className="flex items-center justify-center p-4 py-12">
      <div className="w-full max-w-md space-y-4">
        <form
          onSubmit={handleSubmit(onSubmit)}
          noValidate
          className="flex flex-col gap-5 rounded-xl bg-white p-6 shadow-md dark:bg-custom-dark"
        >
          <h1 className="text-center text-2xl font-bold">
            {t("login-form.login")}
          </h1>

          <Field
            label={t("login-form.username")}
            error={errors.username?.message && t(errors.username.message)}
          >
            <input
              type="text"
              autoComplete="username"
              {...register("username", {
                required: "errors.auth.usernameRequired",
              })}
              className={inputClass}
            />
          </Field>

          <Field
            label={t("login-form.password")}
            error={errors.password?.message && t(errors.password.message)}
          >
            <input
              type="password"
              autoComplete="current-password"
              {...register("password", {
                required: "errors.auth.passwordRequired",
              })}
              className={inputClass}
            />
          </Field>

          <FormError error={error} />

          <button
            type="submit"
            disabled={isSubmitting}
            className={button.primary}
          >
            {isSubmitting ? t("common.processing") : t("login-form.login")}
          </button>

          <p className="text-center text-sm text-gray-600 dark:text-gray-300">
            {t("login-form.noAccount")}{" "}
            <Link
              to="/register"
              className="font-medium text-blue-700 hover:underline dark:text-blue-300"
            >
              {t("login-form.registerLink")}
            </Link>
          </p>
        </form>

        {DEMO_USERNAME && DEMO_PASSWORD && (
          <div className="rounded-xl border border-dashed border-blue-300 p-4 text-center text-sm dark:border-blue-800">
            <p className="font-semibold">{t("login-form.demoTitle")}</p>
            <p className="text-gray-600 dark:text-gray-300">
              {t("login-form.demoText")}
            </p>
            <button
              type="button"
              className={`${button.ghost} mt-2`}
              onClick={() => {
                setValue("username", DEMO_USERNAME);
                setValue("password", DEMO_PASSWORD);
              }}
            >
              {t("login-form.useDemo")}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
