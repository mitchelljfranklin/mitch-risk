import { CalendarClock } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/page-header";
import { SettingsSection } from "@/components/settings-section";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/auth";
import { PERMISSIONS, hasPermission } from "@/lib/permissions";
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
  const canConfigureBoardPack =
    hasPermission(user.permissions, PERMISSIONS.ASSESSMENTS_VIEW) &&
    hasPermission(user.permissions, PERMISSIONS.VENDORS_VIEW);

  const [
    assessment,
    cronLastRunRow,
    cronSettings,
    boardPackSettings,
    boardPackLastSentOn,
  ] = await Promise.all([
    getAssessmentSettings(),
    prisma.appSetting.findUnique({ where: { key: "cron.lastRun" } }),
    getCronSettings(),
    canConfigureBoardPack ? getBoardPackSettings() : Promise.resolve(null),
    canConfigureBoardPack ? getBoardPackLastSentOn() : Promise.resolve(""),
  ]);
  const cronLastRun =
    cronLastRunRow && typeof cronLastRunRow.value === "string"
      ? cronLastRunRow.value
      : null;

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
      >
        <SchedulingForm
          reminderOffsetDays={assessment.reminderOffsetDays}
          escalationAfterDays={assessment.escalationAfterDays}
          defaultDueInDays={assessment.defaultDueInDays}
          cronLastRun={cronLastRun}
          internalSchedulerEnabled={cronSettings.internalSchedulerEnabled}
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
