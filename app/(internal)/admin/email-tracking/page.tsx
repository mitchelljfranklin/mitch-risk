import { coerceSearchParams, type RawSearchParams } from "@/lib/search-params";
import {
  CheckCircle2,
  Inbox,
  Mail,
  TriangleAlert,
  XCircle,
} from "lucide-react";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/page-header";
import { SettingsSection } from "@/components/settings-section";
import { StatCard } from "@/components/stat-card";
import { requirePermission } from "@/lib/auth";
import { PERMISSIONS, hasPermission } from "@/lib/permissions";
import { getEmailLogRetention } from "@/lib/settings";
import { MAX_RETENTION_DAYS } from "@/lib/settings/schema";
import { getEmailLogSummary, listEmailLogs } from "@/lib/db/notifications";
import {
  EMAIL_LOG_STATUSES,
  EMAIL_LOG_TYPES,
  parseEmailLogFilters,
} from "@/lib/schemas/list-filters";
import { EmailTrackingForm } from "../email-tracking";
import { RetentionForm } from "../retention-form";
import { saveEmailLogRetentionSettings } from "../actions";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  const translations = await getTranslations("Admin.emailTracking");
  return { title: translations("metaTitle") };
}

export default async function AdminEmailTrackingPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  const user = await requirePermission(PERMISSIONS.SETTINGS_MANAGE);
  const translations = await getTranslations("Admin.emailTracking");
  const canViewAssessments = hasPermission(
    user.permissions,
    PERMISSIONS.ASSESSMENTS_VIEW,
  );
  const searchParameters = coerceSearchParams(await searchParams);
  const safeFilters = parseEmailLogFilters({
    status: searchParameters.status,
    type: searchParameters.type,
    recipient: searchParameters.recipient,
    fromDate: searchParameters.fromDate,
    toDate: searchParameters.toDate,
    page: searchParameters.emailLogPage,
    pageSize: searchParameters.emailLogPageSize,
  });

  const [emailLogs, emailLogRetention, summary] = await Promise.all([
    listEmailLogs({
      status: safeFilters.status || undefined,
      type: safeFilters.type || undefined,
      recipient: safeFilters.recipient || undefined,
      fromDate: safeFilters.fromDate || undefined,
      toDate: safeFilters.toDate || undefined,
      page: safeFilters.page,
      pageSize: safeFilters.pageSize,
    }),
    getEmailLogRetention(),
    getEmailLogSummary(),
  ]);

  const emailLogStatuses = [...EMAIL_LOG_STATUSES];
  const emailLogTypes = [...EMAIL_LOG_TYPES];

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        icon={Inbox}
        title={translations("title")}
        description={translations("subtitle")}
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard
          label={translations("summary.failed24h")}
          value={summary.failedLast24h}
          note={translations("summary.failed24hNote")}
          tone="warning"
          icon={<TriangleAlert aria-hidden="true" className="size-4" />}
        />
        <StatCard
          label={translations("summary.failedTotal")}
          value={summary.failedTotal}
          note={translations("summary.failedTotalNote")}
          tone="danger"
          icon={<XCircle aria-hidden="true" className="size-4" />}
        />
        <StatCard
          label={translations("summary.sentTotal")}
          value={summary.sentTotal}
          note={translations("summary.sentTotalNote")}
          tone="success"
          icon={<CheckCircle2 aria-hidden="true" className="size-4" />}
        />
      </div>

      <SettingsSection
        icon={Mail}
        title={translations("cardTitle")}
        description={translations("cardDescription")}
      >
        <EmailTrackingForm
          result={emailLogs}
          statuses={emailLogStatuses}
          types={emailLogTypes}
          canViewAssessments={canViewAssessments}
        />
      </SettingsSection>

      <SettingsSection
        icon={Inbox}
        title={translations("retentionTitle")}
        description={translations("retentionDescription")}
      >
        <RetentionForm
          action={saveEmailLogRetentionSettings}
          fieldName="emailLogRetention"
          label={translations("retentionLabel")}
          help={translations("retentionHelp")}
          value={emailLogRetention}
          max={MAX_RETENTION_DAYS}
        />
      </SettingsSection>
    </div>
  );
}
