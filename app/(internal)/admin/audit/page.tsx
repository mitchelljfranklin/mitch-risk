import { coerceSearchParams, type RawSearchParams } from "@/lib/search-params";
import { ScrollText } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/page-header";
import { SettingsSection } from "@/components/settings-section";
import { requirePermission } from "@/lib/auth";
import { PERMISSIONS, hasPermission } from "@/lib/permissions";
import { getAuditRetention } from "@/lib/settings";
import { MAX_RETENTION_DAYS } from "@/lib/settings/schema";
import { listAuditLogs, listAuditActions } from "@/lib/db/audit";
import { listStaffAccounts } from "@/lib/db/users";
import { parseAuditLogFilters } from "@/lib/schemas/list-filters";
import { AuditForm } from "../audit-form";
import { RetentionForm } from "../retention-form";
import { saveAuditRetentionSettings } from "../actions";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  const translations = await getTranslations("Admin.audit");
  return { title: translations("metaTitle") };
}

export default async function AdminAuditPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  const user = await requirePermission(PERMISSIONS.AUDIT_VIEW);
  const translations = await getTranslations("Admin.audit");
  const sp = coerceSearchParams(await searchParams);
  const safeFilters = parseAuditLogFilters({
    action: sp.action,
    userId: sp.userId,
    fromDate: sp.fromDate,
    toDate: sp.toDate,
    page: sp.auditPage,
    pageSize: sp.auditPageSize,
  });

  const [auditLogs, actions, staffAccounts, auditRetention] = await Promise.all(
    [
      listAuditLogs({
        action: safeFilters.action || undefined,
        userId: safeFilters.userId || undefined,
        fromDate: safeFilters.fromDate || undefined,
        toDate: safeFilters.toDate || undefined,
        page: safeFilters.page,
        pageSize: safeFilters.pageSize,
      }),
      listAuditActions(),
      listStaffAccounts(),
      getAuditRetention(),
    ],
  );

  const users = staffAccounts.map((account) => ({
    id: account.id,
    name: account.name,
  }));

  const canManageRetention = hasPermission(
    user.permissions,
    PERMISSIONS.SETTINGS_MANAGE,
  );

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        icon={ScrollText}
        title={translations("title")}
        description={translations("subtitle")}
      />

      <SettingsSection
        icon={ScrollText}
        title={translations("cardTitle")}
        description={translations("cardDescription")}
      >
        <AuditForm
          result={auditLogs}
          actions={actions}
          users={users}
          permissions={user.permissions}
        />
      </SettingsSection>

      {canManageRetention ? (
        <SettingsSection
          icon={ScrollText}
          title={translations("retentionTitle")}
          description={translations("retentionDescription")}
        >
          <RetentionForm
            action={saveAuditRetentionSettings}
            fieldName="auditRetention"
            label={translations("retentionLabel")}
            help={translations("retentionHelp")}
            value={auditRetention}
            max={MAX_RETENTION_DAYS}
          />
        </SettingsSection>
      ) : null}
    </div>
  );
}
