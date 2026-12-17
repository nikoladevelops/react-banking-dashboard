import { QueryClient } from "@tanstack/react-query";
import { errorCodeOf } from "./errors";

/** Retrying a 4xx never helps: only network/server errors get another try. */
function shouldRetry(failureCount: number, error: unknown): boolean {
  const code = errorCodeOf(error);
  const transient = code === "network" || code.startsWith("server.");
  return transient && failureCount < 2;
}

export function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { staleTime: 30_000, retry: shouldRetry },
      mutations: { retry: false },
    },
  });
}

export const queryClient = createQueryClient();
