import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { getData, getPage, send } from "../api/http";
import type {
  Account,
  AdminStats,
  AuditEntry,
  ReconciliationReport,
  Transaction,
} from "../types/api";

export const adminKeys = {
  all: ["admin"] as const,
  stats: ["admin", "stats"] as const,
  pending: (limit: number, offset: number) =>
    ["admin", "pending", { limit, offset }] as const,
  audit: (limit: number, offset: number) =>
    ["admin", "audit", { limit, offset }] as const,
  reconciliation: ["admin", "reconciliation"] as const,
  userAccounts: (userId: string) => ["admin", "userAccounts", userId] as const,
};

export const useAdminStats = () =>
  useQuery({
    queryKey: adminKeys.stats,
    queryFn: () => getData<AdminStats>("/admin/stats"),
  });

export const usePendingTransfers = (limit = 10, offset = 0) =>
  useQuery({
    queryKey: adminKeys.pending(limit, offset),
    queryFn: () =>
      getPage<Transaction>("/admin/transactions/pending", { limit, offset }),
    placeholderData: keepPreviousData,
  });

export const useAuditLog = (limit = 10, offset = 0) =>
  useQuery({
    queryKey: adminKeys.audit(limit, offset),
    queryFn: () => getPage<AuditEntry>("/admin/audit-log", { limit, offset }),
    placeholderData: keepPreviousData,
  });

export const useReconciliation = () =>
  useQuery({
    queryKey: adminKeys.reconciliation,
    queryFn: () => getData<ReconciliationReport>("/admin/reconciliation"),
  });

export const useUserAccounts = (userId: string | undefined) =>
  useQuery({
    queryKey: adminKeys.userAccounts(userId ?? ""),
    queryFn: () => getData<Account[]>(`/admin/users/${userId}/accounts`),
    enabled: !!userId,
  });

/** Admin actions change stats, queues, the audit log and balances at once. */
const useAdminMutation = <TInput, TResult>(
  fn: (input: TInput) => Promise<TResult>,
) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: adminKeys.all }),
  });
};

export const useApproveTransfer = () =>
  useAdminMutation((id: string) =>
    send<Transaction>("post", `/admin/transactions/${id}/approve`),
  );

export const useRejectTransfer = () =>
  useAdminMutation(({ id, reason }: { id: string; reason: string }) =>
    send<Transaction>("post", `/admin/transactions/${id}/reject`, { reason }),
  );

export const useSetAccountStatus = () =>
  useAdminMutation(
    ({ id, status }: { id: string; status: "active" | "frozen" }) =>
      send<Account>("patch", `/admin/accounts/${id}/status`, { status }),
  );

/** The key makes a double click or a retry book the deposit only once. */
export const useDepositCash = () =>
  useAdminMutation(
    ({
      id,
      amount,
      title,
      idempotencyKey,
    }: {
      id: string;
      amount: string;
      title: string;
      idempotencyKey: string;
    }) =>
      send<Transaction>(
        "post",
        `/admin/accounts/${id}/deposit`,
        { amount, title },
        { "Idempotency-Key": idempotencyKey },
      ),
  );
