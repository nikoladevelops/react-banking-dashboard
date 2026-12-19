import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { AuditLog } from "../components/admin/AuditLog";
import { PendingTransfers } from "../components/admin/PendingTransfers";
import { ReconciliationPanel } from "../components/admin/ReconciliationPanel";
import { StatsPanel } from "../components/admin/StatsPanel";
import { UserSearch } from "../components/admin/UserSearch";

function Section({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="space-y-4">
      <h2 id={id} className="text-2xl font-bold text-gray-800 dark:text-white">
        {title}
      </h2>
      {children}
    </section>
  );
}

export default function AdminDashboard() {
  const { t } = useTranslation();

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-10 p-4 py-10">
      <h1 className="text-3xl font-bold text-gray-900 dark:text-white">
        {t("admin.title")}
      </h1>
      <StatsPanel />
      <div className="grid gap-10 lg:grid-cols-[2fr_1fr]">
        <Section id="pending-heading" title={t("admin.pending.title")}>
          <PendingTransfers />
        </Section>
        <Section id="ledger-heading" title={t("admin.reconciliation.title")}>
          <ReconciliationPanel />
        </Section>
      </div>
      <Section id="users-heading" title={t("admin.users.title")}>
        <UserSearch />
      </Section>
      <Section id="audit-heading" title={t("admin.audit.title")}>
        <AuditLog />
      </Section>
    </div>
  );
}
