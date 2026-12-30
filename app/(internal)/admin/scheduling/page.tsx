import { CalendarClock } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { PageHeader } from "@/components/page-header";
import { SettingsSection } from "@/components/settings-section";
import { Badge } from "@/components/ui/badge";
import { getAppSettingRow } from "@/lib/db/app-settings";
import { requirePermission } from "@/lib/auth";
import { PERMISSIONS, hasPermission } from "@/lib/permissions";
import {
  formatSchedulerLastRun,
  isSchedulerHealthy,
  parseSchedulerFailureSummary,
  schedulerFailuresForRun,
} from "@/lib/scheduler-status";
import {
  getAssessmentSettings,
  getBoardPackLastSentOn,
  getBoardPackSettings,
  getCronSettings,
} from "@/lib/settings";
import { SchedulingForm } from "../scheduling-form";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  const translations = await getTranslations("Admin.scheduling");
  return { title: translations("metaTitle") };
}

export default async function AdminSchedulingPage() {
  const user = await requirePermission(PERMISSIONS.SETTINGS_MANAGE);
  const translations = await getTranslations("Admin.scheduling");
  const nowMs = new Date().getTime();
  const canConfigureBoardPack =
    hasPermission(user.permissions, PERMISSIONS.ASSESSMENTS_VIEW) &&
    hasPermission(user.permissions, PERMISSIONS.VENDORS_VIEW);

  const [
    assessment,
    cronLastRunRow,
    cronFailuresRow,
    cronSettings,
    boardPackSettings,
    boardPackLastSentOn,
  ] = await Promise.all([
    getAssessmentSettings(),
    getAppSettingRow("cron.lastRun"),
    getAppSettingRow("cron.lastFailures"),
    getCronSettings(),
    canConfigureBoardPack ? getBoardPackSettings() : Promise.resolve(null),
    canConfigureBoardPack ? getBoardPackLastSentOn() : Promise.resolve(""),
  ]);
  const cronLastRun =
    cronLastRunRow && typeof cronLastRunRow.value === "string"
      ? cronLastRunRow.value
      : null;
  const schedulerFailures = schedulerFailuresForRun(
    cronFailuresRow
      ? parseSchedulerFailureSummary(cronFailuresRow.value)
      : null,
    cronLastRun,
  );
  const schedulerEnabled = cronSettings.internalSchedulerEnabled;
  const schedulerHealthy = isSchedulerHealthy(
    schedulerEnabled,
    cronLastRun,
    nowMs,
    schedulerFailures,
  );
  const lastRunLabel = formatSchedulerLastRun(
    cronLastRun,
    (key, values) => translations(key, values),
    nowMs,
  );
  let schedulerBadgeLabel = translations("schedulerNeedsAttention");
  let schedulerBadgeClass = "bg-warning/10 text-warning-text";
  if (!schedulerEnabled) {
    schedulerBadgeLabel = translations("schedulerDisabledBadge");
    schedulerBadgeClass = "bg-muted text-muted-foreground";
  } else if (schedulerHealthy) {
    schedulerBadgeLabel = translations("schedulerHealthy");
    schedulerBadgeClass = "bg-success/10 text-success-text";
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        icon={CalendarClock}
        title={translations("title")}
        description={translations("subtitle")}
      />

      <SettingsSection
        icon={CalendarClock}
        title={translations("cardTitle")}
        description={translations("cardDescription")}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Badge className={schedulerBadgeClass}>{schedulerBadgeLabel}</Badge>
            <span className="text-muted-foreground text-xs">
              {translations("lastRunShort", { when: lastRunLabel })}
            </span>
          </div>
        }
      >
        <SchedulingForm
          reminderOffsetDays={assessment.reminderOffsetDays}
          escalationAfterDays={assessment.escalationAfterDays}
          defaultDueInDays={assessment.defaultDueInDays}
          internalSchedulerEnabled={schedulerEnabled}
          canConfigureBoardPack={canConfigureBoardPack}
          boardPack={
            boardPackSettings
              ? {
                  enabled: boardPackSettings.enabled,
                  recipients: boardPackSettings.recipients,
                  frequency: boardPackSettings.frequency,
                  dayOfWeek: boardPackSettings.dayOfWeek,
                  dayOfMonth: boardPackSettings.dayOfMonth,
                  lastSentOn: boardPackLastSentOn,
                }
              : null
          }
        />
      </SettingsSection>
    </div>
  );
}
