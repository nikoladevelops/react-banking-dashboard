import axios, { type AxiosError, type InternalAxiosRequestConfig } from "axios";

/** Same-origin "/api" unless the API lives elsewhere (e.g. Vite dev server). */
const baseURL = import.meta.env.VITE_API_BASE_URL || "/api";

const api = axios.create({
  baseURL,
  withCredentials: true,
  timeout: 15_000,
});

/**
 * Endpoints whose 401 means "wrong credentials" or "no session": retrying
 * them after a refresh would be pointless or loop forever.
 */
const NO_REFRESH = [
  "/auth/login",
  "/auth/register",
  "/auth/refresh",
  "/auth/logout",
];

type RetriableConfig = InternalAxiosRequestConfig & { _retried?: boolean };

let refreshInFlight: Promise<void> | null = null;
/** Receives the translation key that explains why the session ended. */
type SessionEndedHandler = (reason: string) => void;
let onSessionExpired: SessionEndedHandler | null = null;

/**
 * Called when the user must log in again: the refresh token was rejected
 * too, or an admin blocked the account while it was signed in.
 */
export function setSessionExpiredHandler(handler: SessionEndedHandler | null) {
  onSessionExpired = handler;
}

/**
 * Access tokens live 15 minutes. When one expires, the first failing request
 * asks for a new pair and every other request that failed meanwhile waits for
 * that same refresh (single flight), then all of them are retried once.
 */
function refreshSession(): Promise<void> {
  refreshInFlight ??= api
    .post("/auth/refresh")
    .then(() => undefined)
    .finally(() => {
      refreshInFlight = null;
    });
  return refreshInFlight;
}

api.interceptors.response.use(undefined, async (error: AxiosError) => {
  const config = error.config as RetriableConfig | undefined;
  const isAuthEndpoint = NO_REFRESH.some((path) =>
    config?.url?.startsWith(path),
  );

  // Blocked while signed in: every further request would fail the same way.
  const errorCode = (error.response?.data as { errorCode?: string } | undefined)
    ?.errorCode;
  if (errorCode === "auth.accountBlocked" && !isAuthEndpoint) {
    onSessionExpired?.("errors.auth.accountBlocked");
    throw error;
  }

  const skip =
    !config ||
    error.response?.status !== 401 ||
    config._retried ||
    isAuthEndpoint;
  if (skip) throw error;

  config._retried = true;
  try {
    await refreshSession();
  } catch (refreshError) {
    // Network or server trouble says nothing about the session: keep it.
    if ((refreshError as AxiosError).response?.status !== 401) throw error;
    // Another tab may have refreshed a moment earlier with the same cookie:
    // ours then presented the token that one had just replaced, and lost.
    // The browser already holds the new cookies, so try the request again
    // before deciding that the session is over.
    try {
      return await api(config);
    } catch (retryError) {
      if ((retryError as AxiosError).response?.status === 401) {
        onSessionExpired?.("toasts.sessionExpired");
      }
      throw retryError;
    }
  }
  return api(config);
});

export default api;
