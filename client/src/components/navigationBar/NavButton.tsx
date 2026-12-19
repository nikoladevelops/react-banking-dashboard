import { NavLink } from "react-router";
import { type ComponentType, type SVGProps } from "react";
import { useUIStore } from "../../uiStore";

interface NavButtonProps {
  to: string;
  SvgIcon?: ComponentType<SVGProps<SVGSVGElement>>;
  SvgIcon2?: ComponentType<SVGProps<SVGSVGElement>>;
  iconWidth?: number;
  iconHeight?: number;
  children: React.ReactNode;
}

export default function NavButton({
  to,
  SvgIcon,
  SvgIcon2,
  iconWidth = 18,
  iconHeight = 18,
  children,
}: NavButtonProps) {
  const closeMainNav = useUIStore((state) => state.closeMainNav);

  return (
    <NavLink
      to={to}
      className="flex nav-link justify-center items-center gap-2 text-black dark:text-white hover-themed transition-colors text-center max-sm:flex-col"
      onClick={closeMainNav}
    >
      <div
        className="flex justify-center items-center text-center"
        aria-hidden="true"
      >
        {SvgIcon && (
          <SvgIcon width={`${iconWidth}px`} height={`${iconHeight}px`} />
        )}
        {SvgIcon2 && (
          <SvgIcon2 width={`${iconWidth}px`} height={`${iconHeight}px`} />
        )}
      </div>
      {children}
    </NavLink>
  );
}
