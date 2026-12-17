import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import api from "../api/axiosInstance";
import { getPage } from "../api/http";
import type { ApiResponse, Transaction } from "../types/api";

export const transactionKeys = {
  all: ["transactions"] as const,
  page: (limit: number, offset: number, accountId?: string) =>
    ["transactions", "page", { limit, offset, accountId }] as const,
};

export const useTransactions = (limit = 5, offset = 0, accountId?: string) =>
  useQuery({
    queryKey: transactionKeys.page(limit, offset, accountId),
    queryFn: () =>
      getPage<Transaction>("/transactions", { limit, offset, accountId }),
    placeholderData: keepPreviousData,
  });

export interface TransferInput {
  fromAccountNumber: string;
  toAccountNumber: string;
  /** Decimal string, e.g. "25.50". */
  amount: string;
  title: string;
  description?: string;
}

export const useCreateTransfer = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      input,
      idempotencyKey,
    }: {
      input: TransferInput;
      idempotencyKey: string;
    }) => {
      const res = await api.post<ApiResponse<Transaction>>(
        "/transactions",
        input,
        {
          headers: { "Idempotency-Key": idempotencyKey },
        },
      );
      return res.data.data as Transaction;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: transactionKeys.all });
      queryClient.invalidateQueries({ queryKey: ["accounts"] });
    },
  });
};
