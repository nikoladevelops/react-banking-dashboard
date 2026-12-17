import { type ReactNode } from "react";
import { Navigate, useLocation } from "react-router";
import Loading from "../../pages/Loading";
import { useUserStore } from "../../userStore";

export default function GuestOnlyRoute({ children }: { children: ReactNode }) {
  const user = useUserStore((state) => state.user);
  const location = useLocation();

  if (user === undefined) return <Loading />;
  if (user !== null) {
    const from = (location.state as { from?: string } | null)?.from;
    const home = user.role === "admin" ? "/admin" : "/profile";
    return <Navigate to={from ?? home} replace />;
  }
  return <>{children}</>;
}
