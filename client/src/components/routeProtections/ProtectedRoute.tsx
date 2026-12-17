import { type ReactNode } from "react";
import { Navigate, useLocation } from "react-router";
import Loading from "../../pages/Loading";
import { useUserStore } from "../../userStore";

export default function ProtectedRoute({ children }: { children: ReactNode }) {
  const user = useUserStore((state) => state.user);
  const location = useLocation();

  if (user === undefined) return <Loading />;
  // Remember where the user was going so login can send them back there.
  if (user === null)
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return <>{children}</>;
}
