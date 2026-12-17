import { create } from "zustand";
import api from "./api/axiosInstance";
import { queryClient } from "./api/queryClient";
import type { SessionUser } from "./types/api";

interface UserStore {
  /** undefined while the session is being checked, null when logged out. */
  user: SessionUser | null | undefined;
  fetchUser: () => Promise<void>;
  /** After login/register: also forgets any data cached for a previous user. */
  setUser: (user: SessionUser | null) => void;
  logout: () => Promise<void>;
}

export const useUserStore = create<UserStore>((set) => ({
  user: undefined,

  fetchUser: async () => {
    try {
      const res = await api.get<{ data: SessionUser }>("/auth/me");
      set({ user: res.data.data });
    } catch {
      set({ user: null });
    }
  },

  setUser: (user) => {
    queryClient.clear();
    set({ user });
  },

  logout: async () => {
    try {
      await api.post("/auth/logout");
    } finally {
      // Even if the request fails the user wants out: forget everything locally.
      queryClient.clear();
      set({ user: null });
    }
  },
}));
