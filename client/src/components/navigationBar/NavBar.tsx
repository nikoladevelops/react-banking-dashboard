import { useTranslation } from "react-i18next";
import NavLogo from "./NavLogo.js";
import NavLinks from "./NavLinks.js";
import NavAuth from "./NavAuth.js";
import MenuBurger from "../../assets/navbar/menu-burger.svg?react";
import Close from "../../assets/navbar/close.svg?react";

import { useUIStore } from "../../uiStore.js";

export default function NavBar() {
  const isMainNavOpen = useUIStore((state) => state.isMainNavOpen);
  const toggleMainNav = useUIStore((state) => state.toggleMainNav);
  const { t } = useTranslation();

  return (
    <>
      <nav className="flex max-2xl:text-2xl max-2xl:flex-col w-full p-10 gap-5 max-2xl:gap-10 justify-between items-center bg-white dark:bg-[#0c0e36] border-b border-gray-200 dark:border-black">
        {/* Logo And Toggle Button */}
        <div className="flex max-2xl:w-full justify-between items-center">
          <NavLogo />
          <button
            type="button"
            onClick={toggleMainNav}
            aria-expanded={isMainNavOpen}
            aria-label={t("nav.menu")}
            className="2xl:hidden hover-themed"
          >
            {isMainNavOpen ? (
              <Close width="45" height="45" aria-hidden="true" />
            ) : (
              <MenuBurger width="45" height="45" aria-hidden="true" />
            )}
          </button>
        </div>
        {/* NavBar Content */}
        <NavLinks
          className={`${isMainNavOpen ? "flex" : "hidden"} 2xl:flex max-2xl:flex-col gap-5 max-2xl:gap-10 justify-center items-center text-center`}
        />
        <NavAuth
          className={`${isMainNavOpen ? "flex" : "hidden"} 2xl:flex max-2xl:flex-col justify-center items-center gap-5 max-2xl:gap-10 text-center`}
        />
      </nav>
    </>
  );
}
