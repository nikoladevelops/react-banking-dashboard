import { useTranslation } from "react-i18next";
import type { UserProfile } from "../types/api";
import { formatDate, formatDateTime } from "../utility/format";
import { Badge } from "./ui/Badge";

/** Read-only personal details. Identifiers arrive masked from the API. */
export function ProfileDetails({ user }: { user: UserProfile }) {
  const { t, i18n } = useTranslation();
  const rows: [string, string | undefined][] = [
    ["settings.username", user.username],
    ["settings.role", t(`roles.${user.role}`)],
    ["settings.email", user.email],
    ["settings.phone", user.phone],
    ["settings.address", user.address],
    ["settings.egn", user.egnMasked],
    ["settings.identityDoc", user.identityDocMasked],
    ["settings.fullNameCyrillic", user.fullNameCyrillic],
    ["settings.fullNameLatin", user.fullNameLatin],
    ["settings.createdAt", formatDate(user.createdAt, i18n.language)],
  ];

  return (
    <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
      {rows
        .filter(([, value]) => value)
        .map(([label, value]) => (
          <div key={label}>
            <dt className="text-xs uppercase tracking-wide text-gray-500 dark:text-gray-400">
              {t(label)}
            </dt>
            <dd className="break-words font-medium text-gray-900 dark:text-white">
              {value}
            </dd>
          </div>
        ))}
      <div>
        <dt className="text-xs uppercase tracking-wide text-gray-500 dark:text-gray-400">
          {t("settings.status")}
        </dt>
        <dd className="mt-1 flex flex-wrap gap-2">
          <Badge tone={user.isBlocked ? "red" : "green"}>
            {user.isBlocked ? t("settings.blocked") : t("settings.active")}
          </Badge>
          {user.lockedUntil && new Date(user.lockedUntil) > new Date() && (
            <Badge tone="yellow">
              {t("settings.lockedUntil", {
                time: formatDateTime(user.lockedUntil, i18n.language),
              })}
            </Badge>
          )}
        </dd>
      </div>
    </dl>
  );
}
