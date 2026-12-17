import type { ReactNode } from "react";

import type { BadgeTone } from "./badgeTones";

const tones: Record<BadgeTone, string> = {
  green: "bg-green-100 text-green-800 dark:bg-green-900/60 dark:text-green-200",
  yellow:
    "bg-amber-100 text-amber-900 dark:bg-amber-900/60 dark:text-amber-100",
  red: "bg-red-100 text-red-800 dark:bg-red-900/60 dark:text-red-200",
  gray: "bg-gray-200 text-gray-700 dark:bg-gray-700 dark:text-gray-200",
  blue: "bg-blue-100 text-blue-800 dark:bg-blue-900/60 dark:text-blue-200",
};

export function Badge({
  tone,
  children,
}: {
  tone: BadgeTone;
  children: ReactNode;
}) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${tones[tone]}`}
    >
      {children}
    </span>
  );
}
