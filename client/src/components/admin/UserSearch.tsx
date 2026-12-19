import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import {
  useSearchUsers,
  type UserSearchFilters,
} from "../../hooks/useUserHooks";
import { formatDate } from "../../utility/format";
import { Badge } from "../ui/Badge";
import { Pagination } from "../ui/Pagination";
import { EmptyState, ErrorState, LoadingState } from "../ui/States";
import { button, inputClass } from "../ui/styles";

const PAGE_SIZE = 10;

export function UserSearch() {
  const { t, i18n } = useTranslation();
  const [draft, setDraft] = useState({
    username: "",
    email: "",
    egn: "",
    isBlocked: false,
  });
  const [filters, setFilters] = useState<UserSearchFilters>({
    limit: PAGE_SIZE,
    offset: 0,
  });
  const { data, isLoading, error, refetch } = useSearchUsers(filters);
  const users = data?.items ?? [];

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    setFilters({
      limit: PAGE_SIZE,
      offset: 0,
      ...(draft.username.trim() ? { username: draft.username.trim() } : {}),
      ...(draft.email.trim() ? { email: draft.email.trim() } : {}),
      ...(draft.egn.trim() ? { egn: draft.egn.trim() } : {}),
      ...(draft.isBlocked ? { isBlocked: true } : {}),
    });
  };

  const input = (name: "username" | "email" | "egn", label: string) => (
    <label className="flex flex-col gap-1 text-sm">
      <span className="font-medium text-gray-700 dark:text-gray-200">
        {label}
      </span>
      <input
        value={draft[name]}
        onChange={(event) => setDraft({ ...draft, [name]: event.target.value })}
        className={inputClass}
      />
    </label>
  );

  return (
    <div className="space-y-4">
      <form
        onSubmit={onSubmit}
        className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-5"
      >
        {input("username", t("admin.users.username"))}
        {input("email", t("admin.users.email"))}
        {input("egn", t("admin.users.egn"))}
        <label className="flex items-center gap-2 pb-2 text-sm">
          <input
            type="checkbox"
            checked={draft.isBlocked}
            onChange={(event) =>
              setDraft({ ...draft, isBlocked: event.target.checked })
            }
          />
          {t("admin.users.onlyBlocked")}
        </label>
        <button type="submit" className={button.primary}>
          {t("common.search")}
        </button>
      </form>

      {isLoading ? (
        <LoadingState />
      ) : error ? (
        <ErrorState error={error} onRetry={() => refetch()} />
      ) : users.length === 0 ? (
        <EmptyState message={t("admin.users.empty")} />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-gray-200 dark:border-gray-700">
          <table className="w-full text-left text-sm">
            <thead className="bg-gray-50 text-gray-600 dark:bg-gray-800 dark:text-gray-300">
              <tr>
                <th className="p-3">{t("admin.users.username")}</th>
                <th className="p-3">{t("admin.users.name")}</th>
                <th className="p-3">{t("admin.users.email")}</th>
                <th className="p-3">{t("admin.users.status")}</th>
                <th className="p-3">{t("admin.users.joined")}</th>
                <th className="p-3">
                  <span className="sr-only">{t("common.actions")}</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 bg-white dark:divide-gray-800 dark:bg-custom-dark">
              {users.map((user) => (
                <tr key={user.id}>
                  <td className="p-3 font-medium">
                    {user.username}
                    {user.role === "admin" && (
                      <span className="ml-2">
                        <Badge tone="blue">{t("roles.admin")}</Badge>
                      </span>
                    )}
                  </td>
                  <td className="p-3">{user.fullNameLatin}</td>
                  <td className="p-3">{user.email}</td>
                  <td className="p-3">
                    <Badge tone={user.isBlocked ? "red" : "green"}>
                      {user.isBlocked
                        ? t("settings.blocked")
                        : t("settings.active")}
                    </Badge>
                  </td>
                  <td className="p-3">
                    {formatDate(user.createdAt, i18n.language)}
                  </td>
                  <td className="p-3 text-right">
                    <Link
                      to={`/users/${encodeURIComponent(user.username)}`}
                      className="font-medium text-blue-700 hover:underline dark:text-blue-300"
                    >
                      {t("admin.users.view")}
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pagination
        page={filters.offset / PAGE_SIZE}
        pageSize={PAGE_SIZE}
        total={data?.total ?? 0}
        onChange={(page) =>
          setFilters({ ...filters, offset: page * PAGE_SIZE })
        }
      />
    </div>
  );
}
