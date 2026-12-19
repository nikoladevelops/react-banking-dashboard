import { type ReactNode } from "react";
import { Navigate, useLocation } from "react-router";
import Loading from "../../pages/Loading";
import NotFound from "../../pages/NotFound";
import { useUserStore } from "../../userStore";

export default function AdminOnlyRoute({ children }: { children: ReactNode }) {
  const user = useUserStore((state) => state.user);
  const location = useLocation();

  if (user === undefined) return <Loading />;
  if (user === null)
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  // Non-admins see a 404 so the route's existence is not advertised. The API
  // enforces the real check: this only keeps the UI honest.
  if (user.role !== "admin") return <NotFound />;
  return <>{children}</>;
}
