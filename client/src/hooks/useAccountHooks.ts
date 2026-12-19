import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { getPage, send } from "../api/http";
import type { Account } from "../types/api";
import type { AccountType, Currency } from "../types/enums";

export const accountKeys = {
  all: ["accounts"] as const,
  page: (limit: number, offset: number, includeClosed: boolean) =>
    ["accounts", "page", { limit, offset, includeClosed }] as const,
  everything: ["accounts", "everything"] as const,
};

export const useAccounts = (limit = 4, offset = 0, includeClosed = false) =>
  useQuery({
    queryKey: accountKeys.page(limit, offset, includeClosed),
    queryFn: () =>
      getPage<Account>("/accounts", { limit, offset, includeClosed }),
    placeholderData: keepPreviousData,
  });

/** Every open account of the user (the API allows at most 10). */
export const useAllAccounts = () =>
  useQuery({
    queryKey: accountKeys.everything,
    queryFn: async () =>
      (await getPage<Account>("/accounts", { limit: 100 })).items,
  });

export const useCreateAccount = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: {
      name: string;
      type: AccountType;
      currency: Currency;
    }) => send<Account>("post", "/accounts", data),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: accountKeys.all }),
  });
};

export const useRenameAccount = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, name }: { id: string; name: string }) =>
      send<Account>("patch", `/accounts/${id}`, { name }),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: accountKeys.all }),
  });
};

/** Accounts are closed, never deleted, so their history stays readable. */
export const useCloseAccount = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => send<Account>("delete", `/accounts/${id}`),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: accountKeys.all }),
  });
};
