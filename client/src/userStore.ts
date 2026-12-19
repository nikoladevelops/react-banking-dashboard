import { isAxiosError } from "axios";
import { create } from "zustand";
import api from "./api/axiosInstance";
import { queryClient } from "./api/queryClient";
import type { SessionUser } from "./types/api";

interface UserStore {
  /** undefined while the session is being checked, null when logged out. */
  user: SessionUser | null | undefined;
  /**
   * The session could not be checked at all (server unreachable, overloaded
   * or failing). Not the same as "signed out": the app shows a retry screen
   * instead of sending a possibly signed-in user to the login page.
   */
  sessionCheckFailed: boolean;
  fetchUser: () => Promise<void>;
  /** After login/register: also forgets any data cached for a previous user. */
  setUser: (user: SessionUser | null) => void;
  logout: () => Promise<void>;
}

export const useUserStore = create<UserStore>((set) => ({
  user: undefined,
  sessionCheckFailed: false,

  fetchUser: async () => {
    set({ sessionCheckFailed: false });
    try {
      const res = await api.get<{ data: SessionUser }>("/auth/me");
      set({ user: res.data.data });
    } catch (err) {
      // 401: no valid session (the refresh was already tried); 403: blocked.
      const status = isAxiosError(err) ? err.response?.status : undefined;
      if (status === 401 || status === 403) set({ user: null });
      else set({ sessionCheckFailed: true });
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
