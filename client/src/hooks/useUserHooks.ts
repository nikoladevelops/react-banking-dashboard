import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { getData, getPage, send } from "../api/http";
import type { UserProfile } from "../types/api";

export const userKeys = {
  all: ["users"] as const,
  byId: (id: string) => ["users", "id", id] as const,
  byUsername: (username: string) => ["users", "username", username] as const,
  search: (filters: UserSearchFilters) => ["users", "search", filters] as const,
};

export const useUserById = (id: string | undefined) =>
  useQuery({
    queryKey: userKeys.byId(id ?? ""),
    queryFn: () => getData<UserProfile>(`/users/${id}`),
    enabled: !!id,
  });

export const useUserByUsername = (username: string | undefined) =>
  useQuery({
    queryKey: userKeys.byUsername(username ?? ""),
    queryFn: () =>
      getData<UserProfile>(
        `/users/username/${encodeURIComponent(username ?? "")}`,
      ),
    enabled: !!username,
  });

export interface UserSearchFilters {
  username?: string;
  email?: string;
  egn?: string;
  isBlocked?: boolean;
  limit: number;
  offset: number;
}

export const useSearchUsers = (filters: UserSearchFilters) =>
  useQuery({
    queryKey: userKeys.search(filters),
    queryFn: () =>
      getPage<UserProfile>("/users", {
        ...filters,
        isBlocked: filters.isBlocked ? "true" : undefined,
      }),
    placeholderData: keepPreviousData,
  });

const useSetBlocked = (block: boolean) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (username: string) =>
      send<UserProfile>(
        "patch",
        `/users/${block ? "block" : "unblock"}/${encodeURIComponent(username)}`,
      ),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: userKeys.all });
      queryClient.invalidateQueries({ queryKey: ["admin"] });
    },
  });
};

export const useBlockUser = () => useSetBlocked(true);
export const useUnblockUser = () => useSetBlocked(false);

export const useChangePassword = () =>
  useMutation({
    mutationFn: (data: {
      currentPassword: string;
      newPassword: string;
      confirmNewPassword: string;
    }) => send("post", "/auth/change-password", data),
  });
