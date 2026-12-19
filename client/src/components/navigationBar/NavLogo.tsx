import { Link } from "react-router";
import KestrelLogo from "../../assets/navbar/kestrel-logo.svg?react";
import { useUIStore } from "../../uiStore";

interface NavLogoProps {
  logoWidth?: number;
  logoHeight?: number;
  className?: string;
}

export default function NavLogo({
  logoWidth = 200,
  logoHeight = 44,
  className,
}: NavLogoProps) {
  const closeMainNav = useUIStore((state) => state.closeMainNav);

  return (
    <div className={className}>
      <Link
        to="/"
        className="inline-flex items-center justify-center text-blue-700 dark:text-white"
        onClick={closeMainNav}
      >
        <KestrelLogo
          width={logoWidth}
          height={logoHeight}
          className="hover-themed"
        />
      </Link>
    </div>
  );
}
