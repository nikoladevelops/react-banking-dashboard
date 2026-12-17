import { NavLink } from "react-router";
import { useTranslation } from "react-i18next";
import { useUserStore } from "../../userStore";
import { useUIStore } from "../../uiStore";
import LogoutButton from "./LogoutButton";
import NavButton from "./NavButton";
import Settings from "../../assets/navbar/settings.svg?react";

const linkClass = "nav-link flex items-center hover-themed transition-colors";

export default function NavAuth({ className }: { className?: string }) {
  const { t } = useTranslation();
  const user = useUserStore((state) => state.user);
  const closeMainNav = useUIStore((state) => state.closeMainNav);

  return (
    <div className={className}>
      {!user ? (
        <>
          <NavLink to="/register" className={linkClass} onClick={closeMainNav}>
            {t("nav.register")}
          </NavLink>
          <NavLink to="/login" className={linkClass} onClick={closeMainNav}>
            {t("nav.login")}
          </NavLink>
        </>
      ) : (
        <>
          {user.role === "admin" && (
            <NavLink to="/admin" className={linkClass} onClick={closeMainNav}>
              {t("nav.adminDashboard")}
            </NavLink>
          )}
          <NavLink to="/profile" className={linkClass} onClick={closeMainNav}>
            {t("nav.profile")}
          </NavLink>
          <NavButton to="/settings" SvgIcon={Settings}>
            {t("nav.settings")}
          </NavButton>
          <LogoutButton />
        </>
      )}
    </div>
  );
}
