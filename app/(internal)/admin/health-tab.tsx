import Link from "next/link";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SectionCard } from "@/components/section-card";
import { getBuildInfo, getUptimeSeconds } from "@/lib/build-info";
import { getUpdateState } from "@/lib/updates";
import { prisma } from "@/lib/prisma";
import { getCronSettings } from "@/lib/settings";
import { getFormatter, getTranslations } from "next-intl/server";
import { checkForUpdateAction, saveUpdateSettingsAction } from "./actions";

async function getDbStatus(): Promise<"ok" | "error"> {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return "ok";
  } catch {
    return "error";
  }
}

function formatUptime(seconds: number, lessThanMinute: string): string {
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const parts: string[] = [];
  if (days > 0) parts.push(`${days}d`);
  if (hours > 0) parts.push(`${hours}h`);
  if (minutes > 0) parts.push(`${minutes}m`);
  return parts.length > 0 ? parts.join(" ") : lessThanMinute;
}

export async function HealthTab() {
  const translations = await getTranslations("Admin.health");
  const formatter = await getFormatter();
  const build = getBuildInfo();
  const uptime = getUptimeSeconds();
  const memoryUsage = Math.round(process.memoryUsage().heapUsed / 1024 / 1024);
  const [dbStatus, updateState, cronSettings, cronLastRunRow] =
    await Promise.all([
      getDbStatus(),
      getUpdateState(),
      getCronSettings(),
      prisma.appSetting.findUnique({ where: { key: "cron.lastRun" } }),
    ]);
  const cronLastRun =
    cronLastRunRow && typeof cronLastRunRow.value === "string"
      ? cronLastRunRow.value
      : null;
  const updateStatusKey =
    !updateState.checkedAt && !updateState.latestVersion
      ? "updatesNotChecked"
      : updateState.lastError
        ? "updatesUnableToCheck"
        : updateState.updateAvailable
          ? "updatesUpdateAvailable"
          : "updatesUpToDate";
  const updateStatusVariant = updateState.lastError
    ? "destructive"
    : updateState.updateAvailable
      ? "default"
      : "secondary";

  return (
    <div className="flex flex-col gap-6">
      <SectionCard title={translations("application")}>
        <div className="grid gap-3 text-sm">
          <div className="flex items-center justify-between">
            <span className="text-muted-foreground">
              {translations("status")}
            </span>
            <Badge className="bg-success/10 text-success-text">
              {translations("running")}
            </Badge>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-muted-foreground">
              {translations("version")}
            </span>
            <span className="font-mono text-xs">{build.version}</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-muted-foreground">
              {translations("commit")}
            </span>
            <span className="font-mono text-xs">
              {build.commit !== "unknown" ? build.commit : "—"}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-muted-foreground">
              {translations("buildTime")}
            </span>
            <span className="text-xs">
              {build.buildTime
                ? formatter.dateTime(new Date(build.buildTime), {
                    dateStyle: "medium",
                    timeStyle: "short",
                  })
                : "—"}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-muted-foreground">
              {translations("uptime")}
            </span>
            <span className="text-xs">
              {formatUptime(uptime, translations("lessThanMinute"))}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-muted-foreground">
              {translations("memory")}
            </span>
            <span className="text-xs">{memoryUsage} MB</span>
          </div>
        </div>
      </SectionCard>

      <SectionCard title={translations("schedulerTitle")}>
        <div className="grid gap-3 text-sm">
          <p className="text-muted-foreground text-xs">
            {cronSettings.internalSchedulerEnabled
              ? translations("schedulerHintEnabled")
              : translations("schedulerHintDisabled", {
                  endpoint: "/api/cron/run",
                })}
          </p>
          <div className="flex items-center justify-between gap-3">
            <span className="text-muted-foreground">
              {translations("status")}
            </span>
            <Badge
              className={
                cronSettings.internalSchedulerEnabled
                  ? "bg-success/10 text-success-text"
                  : "bg-muted text-muted-foreground"
              }
            >
              {cronSettings.internalSchedulerEnabled
                ? translations("schedulerEnabled")
                : translations("schedulerDisabled")}
            </Badge>
          </div>
          <div className="flex items-center justify-between gap-3">
            <span className="text-muted-foreground">
              {translations("schedulerLastRun")}
            </span>
            <span className="text-xs">
              {cronLastRun
                ? formatter.dateTime(new Date(cronLastRun), {
                    dateStyle: "medium",
                    timeStyle: "short",
                  })
                : translations("schedulerNever")}
            </span>
          </div>
          <Link
            href="/admin/scheduling"
            className="text-primary-text w-fit text-xs hover:underline"
          >
            {translations("schedulerManage")}
          </Link>
        </div>
      </SectionCard>

      <SectionCard title={translations("updatesTitle")}>
        <div className="grid gap-4 text-sm">
          <p className="text-muted-foreground text-xs">
            {translations("updatesDescription")}
          </p>
          <div className="flex items-center justify-between">
            <span className="text-muted-foreground">
              {translations("updatesStatus")}
            </span>
            <Badge variant={updateStatusVariant}>
              {translations(updateStatusKey)}
            </Badge>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-muted-foreground">
              {translations("updatesCurrentVersion")}
            </span>
            <span className="font-mono text-xs">
              {updateState.currentVersion}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-muted-foreground">
              {translations("updatesLatestVersion")}
            </span>
            <span className="font-mono text-xs">
              {updateState.latestVersion || "-"}
            </span>
          </div>
          {updateState.updateAvailable && updateState.releaseUrl ? (
            <Link
              href={updateState.releaseUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-primary-text text-xs hover:underline"
            >
              {translations("updatesReleaseNotes")}
            </Link>
          ) : null}
          {updateState.lastError ? (
            <p className="text-destructive text-xs">
              {translations("updatesCheckFailedHint")}
            </p>
          ) : null}
          <div className="flex items-center justify-between">
            <span className="text-muted-foreground">
              {translations("updatesLastChecked")}
            </span>
            <span className="text-xs">
              {updateState.checkedAt
                ? formatter.dateTime(new Date(updateState.checkedAt), {
                    dateStyle: "medium",
                    timeStyle: "short",
                  })
                : translations("updatesNever")}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2 border-t pt-3">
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
            {updateState.enabled
              ? translations("updatesAutomaticOn")
              : translations("updatesAutomaticOff")}
          </p>
        </div>
      </SectionCard>

      <SectionCard title={translations("database")}>
        <div className="grid gap-3 text-sm">
          <div className="flex items-center justify-between">
            <span className="text-muted-foreground">
              {translations("connection")}
            </span>
            <Badge
              className={
                dbStatus === "ok"
                  ? "bg-success/10 text-success-text"
                  : "bg-destructive/10 text-destructive-text"
              }
            >
              {dbStatus === "ok"
                ? translations("connected")
                : translations("error")}
            </Badge>
          </div>
        </div>
      </SectionCard>
    </div>
  );
}
