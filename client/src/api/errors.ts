import axios from "axios";
import i18n from "i18next";
import type { ApiResponse } from "../types/api";

/**
 * The API answers errors with a stable `errorCode` (e.g. "auth.invalidCredentials")
 * that maps to a translation under `errors.*`.
 */
export function errorCodeOf(error: unknown): string {
  if (axios.isAxiosError<ApiResponse>(error)) {
    const code = error.response?.data?.errorCode;
    if (code) return code;
    if (!error.response) return "network";
  }
  return "unexpected";
}

/** Translation key for an error, falling back to a generic message for unknown codes. */
export function errorMessageKey(
  error: unknown,
  exists: (key: string) => boolean = (key) => i18n.exists(key),
): string {
  const key = `errors.${errorCodeOf(error)}`;
  return exists(key) ? key : "errors.unexpected";
}

export function isApiError(error: unknown, code: string): boolean {
  return errorCodeOf(error) === code;
}

/**
 * Per-field problems from a 400 response (`details: [{ path, errorKey }]`),
 * as translation keys, so forms can show them next to the right input.
 */
export function fieldErrorsOf(
  error: unknown,
): { field: string; key: string }[] {
  if (!axios.isAxiosError<ApiResponse>(error)) return [];
  return (error.response?.data?.details ?? []).map((detail) => ({
    field: detail.path,
    key: `errors.${detail.errorKey}`,
  }));
}
