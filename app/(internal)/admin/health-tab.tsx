import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { InfoCallout } from "@/components/info-callout";
import { SectionCard } from "@/components/section-card";
import { StatCard } from "@/components/stat-card";
import { getBuildInfo } from "@/lib/build-info";
import { getAppSettingRow } from "@/lib/db/app-settings";
import { pingDatabase } from "@/lib/db/health";
import { parseEmailList } from "@/lib/report-schedule";
import {
  formatSchedulerLastRun,
  isSchedulerHealthy,
  localizeSchedulerFailureMessage,
  localizeSchedulerJobName,
  parseSchedulerFailureSummary,
  parseSchedulerTimestamp,
  schedulerFailuresForRun,
} from "@/lib/scheduler-status";
import {
  getBoardPackLastSentOn,
  getBoardPackSettings,
  getCronSettings,
  getScoringRescorePending,
} from "@/lib/settings";
import { getUpdateState } from "@/lib/updates";
import { checkForUpdateAction, saveUpdateSettingsAction } from "./actions";
import { ScoringRescoreBanner } from "./scoring-rescore-banner";

type KpiTone = "success" | "warning" | "danger" | "info" | "neutral";

const SUCCESS_BADGE_CLASS = "bg-success/10 text-success-text";
const WARNING_BADGE_CLASS = "bg-warning/10 text-warning-text";
const MUTED_BADGE_CLASS = "bg-muted text-muted-foreground";

async function getDbStatus(): Promise<"ok" | "error"> {
  try {
    await pingDatabase();
    return "ok";
  } catch {
    return "error";
  }
}

export async function HealthTab({
  canConfigureBoardPack,
}: {
  canConfigureBoardPack: boolean;
}) {
  const translations = await getTranslations("Admin.health");
  const schedulingTranslations = await getTranslations("Admin.scheduling");
  const formatter = await getFormatter();
  const locale = await getLocale();
  const nowMs = new Date().getTime();
  const build = getBuildInfo();
  const [
    dbStatus,
    updateState,
    cronSettings,
    cronLastRunRow,
    cronFailuresRow,
    boardPackSettings,
    boardPackLastSentOn,
    rescorePending,
  ] = await Promise.all([
    getDbStatus(),
    getUpdateState(),
    getCronSettings(),
    getAppSettingRow("cron.lastRun"),
    getAppSettingRow("cron.lastFailures"),
    canConfigureBoardPack ? getBoardPackSettings() : Promise.resolve(null),
    canConfigureBoardPack ? getBoardPackLastSentOn() : Promise.resolve(""),
    getScoringRescorePending(),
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
  const cronLastRunDate = parseSchedulerTimestamp(cronLastRun);
  const boardPackLastSentDate = boardPackLastSentOn
    ? parseSchedulerTimestamp(`${boardPackLastSentOn}T00:00:00Z`)
    : null;
  const schedulerEnabled = cronSettings.internalSchedulerEnabled;
  const schedulerHealthy = isSchedulerHealthy(
    schedulerEnabled,
    cronLastRun,
    nowMs,
    schedulerFailures,
  );
  const lastRunLabel = formatSchedulerLastRun(
    cronLastRun,
    (key, values) => schedulingTranslations(key, values),
    nowMs,
  );
  const updatesNotChecked =
    !updateState.checkedAt && !updateState.latestVersion;
  const updateStatusKey = updatesNotChecked
    ? "updatesNotChecked"
    : updateState.lastError
      ? "updatesUnableToCheck"
      : updateState.updateAvailable
        ? "updatesUpdateAvailable"
        : "updatesUpToDate";
  const updateStatusClass = updateState.lastError
    ? "bg-destructive/10 text-destructive-text"
    : updateState.updateAvailable
      ? "bg-primary/10 text-primary-text"
      : updatesNotChecked
        ? MUTED_BADGE_CLASS
        : SUCCESS_BADGE_CLASS;

  let updatesKpiValue = translations("updatesUpToDate");
  let updatesKpiTone: KpiTone = "success";
  let UpdatesKpiIcon: LucideIcon = CheckCircle2;
  if (updatesNotChecked) {
    updatesKpiValue = translations("updatesKpiNotChecked");
    updatesKpiTone = "warning";
    UpdatesKpiIcon = TriangleAlert;
  } else if (updateState.lastError) {
    updatesKpiValue = translations("updatesUnableToCheck");
    updatesKpiTone = "danger";
    UpdatesKpiIcon = TriangleAlert;
  } else if (updateState.updateAvailable) {
    updatesKpiValue = translations("updatesUpdateAvailable");
    updatesKpiTone = "info";
    UpdatesKpiIcon = TriangleAlert;
  }

  const schedulerKpiTone: KpiTone = !schedulerEnabled
    ? "neutral"
    : schedulerHealthy
      ? "success"
      : "warning";
  const SchedulerKpiIcon: LucideIcon = !schedulerEnabled
    ? Clock
    : schedulerHealthy
      ? CheckCircle2
      : TriangleAlert;
  const schedulerKpiNote = !schedulerEnabled
    ? translations("schedulerKpiDisabled")
    : schedulerFailures.length > 0
      ? translations("schedulerKpiFailures")
      : translations("schedulerKpiEnabled");

  let lastRunBadgeLabel = translations("needsAttention");
  let lastRunBadgeClass = WARNING_BADGE_CLASS;
  if (!schedulerEnabled) {
    lastRunBadgeLabel = translations("schedulerDisabled");
    lastRunBadgeClass = MUTED_BADGE_CLASS;
  } else if (schedulerHealthy) {
    lastRunBadgeLabel = translations("healthy");
    lastRunBadgeClass = SUCCESS_BADGE_CLASS;
  }

  let boardPackSummary: string | null = null;
  let boardPackBadgeLabel: string | null = null;
  let boardPackBadgeClass = MUTED_BADGE_CLASS;
  if (boardPackSettings) {
    if (!boardPackSettings.enabled) {
      boardPackSummary = translations("boardPackDisabled");
      boardPackBadgeLabel = translations("schedulerDisabled");
    } else {
      const recipients = parseEmailList(boardPackSettings.recipients);
      const frequencyLabel =
        boardPackSettings.frequency === "weekly"
          ? schedulingTranslations("boardPack.frequencyWeekly")
          : schedulingTranslations("boardPack.frequencyMonthly");
      let scheduleLabel = translations("boardPackDayOfMonth", {
        day: boardPackSettings.dayOfMonth,
      });
      if (boardPackSettings.frequency === "weekly") {
        const weekdayFormatter = new Intl.DateTimeFormat(locale, {
          weekday: "long",
          timeZone: "UTC",
        });
        scheduleLabel = weekdayFormatter.format(
          new Date(Date.UTC(2024, 0, 7 + boardPackSettings.dayOfWeek)),
        );
      }
      const recipientLabel = translations("boardPackRecipientsCount", {
        count: recipients.length,
      });
      boardPackSummary = [frequencyLabel, scheduleLabel, recipientLabel].join(
        " · ",
      );
      if (boardPackLastSentDate) {
        const dateFormatter = new Intl.DateTimeFormat(locale, {
          day: "2-digit",
          month: "short",
          year: "numeric",
          timeZone: "UTC",
        });
        const sentDate = dateFormatter.format(boardPackLastSentDate);
        boardPackBadgeLabel = translations("boardPackSent", {
          date: sentDate,
        });
        boardPackBadgeClass = SUCCESS_BADGE_CLASS;
      } else {
        boardPackBadgeLabel = translations("boardPackNotSent");
      }
    }
  }

  const commitLabel = build.commit !== "unknown" ? build.commit : "—";

  return (
    <div className="flex flex-col gap-6">
      {rescorePending ? <ScoringRescoreBanner /> : null}
      {schedulerFailures.length > 0 ? (
        <InfoCallout
          tone="warning"
          title={translations("jobFailuresTitle", {
            count: schedulerFailures.length,
          })}
        >
          <ul className="flex flex-col gap-1">
            {schedulerFailures.map((failure) => (
              <li key={failure.job}>
                <span className="font-medium">
                  {localizeSchedulerJobName(failure.job, (key, values) =>
                    translations(key, values),
                  )}
                </span>
                :{" "}
                <span dir="auto">
                  {localizeSchedulerFailureMessage(
                    failure.message,
                    (key, values) => translations(key, values),
                  )}
                </span>
              </li>
            ))}
          </ul>
        </InfoCallout>
      ) : null}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          icon={<CheckCircle2 aria-hidden="true" className="size-4" />}
          tone="success"
          value={translations("running")}
          label={translations("application")}
          note={translations("applicationKpiNote", {
            version: build.version,
            commit: commitLabel,
          })}
        />
        <StatCard
          icon={
            dbStatus === "ok" ? (
              <CheckCircle2 aria-hidden="true" className="size-4" />
            ) : (
              <TriangleAlert aria-hidden="true" className="size-4" />
            )
          }
          tone={dbStatus === "ok" ? "success" : "danger"}
          value={
            dbStatus === "ok"
              ? translations("connected")
              : translations("error")
          }
          label={translations("database")}
          note={
            dbStatus === "ok"
              ? translations("databaseHealthy")
              : translations("databaseUnhealthy")
          }
        />
        <StatCard
          icon={<SchedulerKpiIcon aria-hidden="true" className="size-4" />}
          tone={schedulerKpiTone}
          value={lastRunLabel}
          label={translations("schedulerTitle")}
          note={schedulerKpiNote}
        />
        <StatCard
          icon={<UpdatesKpiIcon aria-hidden="true" className="size-4" />}
          tone={updatesKpiTone}
          value={updatesKpiValue}
          label={translations("updatesTitle")}
          note={
            updateState.enabled
              ? translations("updatesKpiAutomaticOn")
              : translations("updatesKpiAutomaticOff")
          }
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <SectionCard
          title={translations("scheduledJobsTitle")}
          description={translations("scheduledJobsDescription")}
          actions={
            <Link
              href="/admin/scheduling"
              className="text-primary-text inline-flex items-center gap-1 rounded-sm text-xs font-medium underline-offset-4 hover:underline"
            >
              {translations("configure")}
              <ArrowRight
                aria-hidden="true"
                className="size-3.5 rtl:rotate-180"
              />
            </Link>
          }
        >
          <div className="divide-border/60 flex flex-col divide-y">
            <div className="flex items-start justify-between gap-3 py-3 first:pt-0">
              <div className="min-w-0">
                <p className="text-sm font-medium">
                  {translations("builtInScheduler")}
                </p>
                <p className="text-muted-foreground mt-0.5 text-xs">
                  {translations("builtInSchedulerDescription")}
                </p>
              </div>
              <Badge
                className={
                  schedulerEnabled ? SUCCESS_BADGE_CLASS : MUTED_BADGE_CLASS
                }
              >
                {schedulerEnabled
                  ? translations("schedulerEnabled")
                  : translations("schedulerDisabled")}
              </Badge>
            </div>
            <div className="flex items-start justify-between gap-3 py-3">
              <div className="min-w-0">
                <p className="text-sm font-medium">
                  {translations("schedulerLastRun")}
                </p>
                <p className="text-muted-foreground mt-0.5 text-xs">
                  {cronLastRunDate
                    ? formatter.dateTime(cronLastRunDate, {
                        dateStyle: "medium",
                        timeStyle: "short",
                        timeZone: "UTC",
                      })
                    : translations("schedulerNever")}
                </p>
              </div>
              <Badge className={lastRunBadgeClass}>{lastRunBadgeLabel}</Badge>
            </div>
            {boardPackSummary && boardPackBadgeLabel ? (
              <div className="flex items-start justify-between gap-3 py-3 last:pb-0">
                <div className="min-w-0">
                  <p className="text-sm font-medium">
                    {translations("boardPackTitle")}
                  </p>
                  <p className="text-muted-foreground mt-0.5 text-xs">
                    {boardPackSummary}
                  </p>
                </div>
                <Badge className={boardPackBadgeClass}>
                  {boardPackBadgeLabel}
                </Badge>
              </div>
            ) : null}
          </div>
        </SectionCard>

        <SectionCard
          title={translations("updatesTitle")}
          description={translations("updatesDescription")}
        >
          <div className="flex flex-col gap-2.5 text-sm">
            <div className="flex items-center justify-between gap-3">
              <span className="text-muted-foreground">
                {translations("updatesCurrentVersion")}
              </span>
              <span className="font-mono text-xs">
                {updateState.currentVersion}
              </span>
            </div>
            {updateState.latestVersion ? (
              <div className="flex items-center justify-between gap-3">
                <span className="text-muted-foreground">
                  {translations("updatesLatestVersion")}
                </span>
                <span className="font-mono text-xs">
                  {updateState.latestVersion}
                </span>
              </div>
            ) : null}
            <div className="flex items-center justify-between gap-3">
              <span className="text-muted-foreground">
                {translations("updatesStatus")}
              </span>
              <Badge className={updateStatusClass}>
                {translations(updateStatusKey)}
              </Badge>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-muted-foreground">
                {translations("updatesAutomaticChecks")}
              </span>
              <Badge
                className={
                  updateState.enabled ? SUCCESS_BADGE_CLASS : MUTED_BADGE_CLASS
                }
              >
                {updateState.enabled
                  ? translations("updatesOn")
                  : translations("updatesOff")}
              </Badge>
            </div>
            {updateState.updateAvailable && updateState.releaseUrl ? (
              <Link
                href={updateState.releaseUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-primary-text w-fit rounded-sm text-xs underline-offset-4 hover:underline"
              >
                {translations("updatesReleaseNotes")}
              </Link>
            ) : null}
            {updateState.lastError ? (
              <p className="text-destructive text-xs">
                {translations("updatesCheckFailedHint")}
              </p>
            ) : null}
            {updateState.checkedAt ? (
              <div className="flex items-center justify-between gap-3">
                <span className="text-muted-foreground">
                  {translations("updatesLastChecked")}
                </span>
                <span className="text-xs">
                  {formatter.dateTime(new Date(updateState.checkedAt), {
                    dateStyle: "medium",
                    timeStyle: "short",
                    timeZone: "UTC",
                  })}
                </span>
              </div>
            ) : null}
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <form action={checkForUpdateAction}>
                <Button type="submit" variant="outline" size="sm">
                  {translations("updatesCheckNow")}
                </Button>
              </form>
              <form action={saveUpdateSettingsAction}>
                <input
                  type="hidden"
                  name="enabled"
                  value={updateState.enabled ? "false" : "true"}
                />
                <Button type="submit" variant="outline" size="sm">
                  {updateState.enabled
                    ? translations("updatesDisableAutomatic")
                    : translations("updatesEnableAutomatic")}
                </Button>
              </form>
            </div>
            <p className="text-muted-foreground text-xs">
              {translations("updatesCheckHint")}
            </p>
          </div>
        </SectionCard>
      </div>
    </div>
  );
}
