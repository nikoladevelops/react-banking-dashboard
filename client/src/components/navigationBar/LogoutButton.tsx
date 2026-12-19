import { useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import Logout from "../../assets/navbar/shutdown.svg?react";
import { useUserStore } from "../../userStore";
import { useUIStore } from "../../uiStore";

export default function LogoutButton() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const logout = useUserStore((state) => state.logout);
  const closeMainNav = useUIStore((state) => state.closeMainNav);

  const logOut = async () => {
    closeMainNav();
    try {
      await logout();
    } catch {
      // The local session is cleared either way.
    }
    navigate("/");
  };

  return (
    <button
      type="button"
      onClick={logOut}
      className="flex items-center gap-2 text-center transition-colors hover-themed max-sm:flex-col"
    >
      <Logout className="h-4 w-5" aria-hidden="true" />
      {t("nav.logout")}
    </button>
  );
}
