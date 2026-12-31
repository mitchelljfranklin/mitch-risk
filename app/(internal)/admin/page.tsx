import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getFormatter, getTranslations } from "next-intl/server";
import {
  CalendarClock,
  CheckCircle2,
  ChevronRight,
  Circle,
  Database,
  HardDrive,
  HeartPulse,
  Mail,
  ScrollText,
  Settings,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/page-header";
import { SectionCard } from "@/components/section-card";
import {
  AdminHomeDirectory,
  type AdminHomeDirectoryGroup,
  type AdminHomeDirectoryHintTone,
} from "@/components/admin-home-directory";
import { requireUser } from "@/lib/auth";
import { PERMISSIONS, hasPermission } from "@/lib/permissions";
import {
  canAccessAdminSection,
  findAdminSectionByHref,
  listAccessibleAdminGroups,
} from "@/lib/admin-nav";
import {
  buildSetupChecklist,
  canAccessSetupChecklistItem,
  countCustomisedEmailTemplates,
} from "@/lib/admin-home";
import { listAuditLogs } from "@/lib/db/audit";
import { auditActionLabel } from "@/lib/audit-meta";
import { getAppSettingRow } from "@/lib/db/app-settings";
import { listApiKeysForAdmin } from "@/lib/db/api-keys";
import { pingDatabase } from "@/lib/db/health";
import { listWebhookEndpoints } from "@/lib/db/webhooks";
import {
  getApiEnabled,
  getAppearanceSettings,
  getAssessmentSettings,
  getAuditRetention,
  getCronSettings,
  getEmailLogRetention,
  getEmailSettings,
  getEmailTemplateSettings,
  getOrganizationSettings,
  getScoringRescorePending,
  getSsoSecretConfigured,
  getSsoSettings,
  getStorageSettingsView,
  getTrustCenterSettings,
  type StorageSettingsView,
} from "@/lib/settings";
import { resolveLandingPath } from "@/lib/landing";
import { parseSchedulerTimestamp } from "@/lib/scheduler-status";
import {
  countConfiguredSsoProviders,
  getEntraIdTenantIssuerFromEnv,
} from "@/lib/sso-policy";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const translate = await getTranslations("Admin.home");
  return { title: translate("metaTitle") };
}

type HealthRow = {
  key: string;
  icon: typeof Database;
  label: string;
  detail?: string;
  badgeLabel: string;
  badgeClassName: string;
};

const SUCCESS_BADGE_CLASS =
  "bg-success/10 text-success-text border-transparent";
const WARNING_BADGE_CLASS =
  "bg-warning/10 text-warning-text border-transparent";
const ERROR_BADGE_CLASS =
  "bg-destructive/10 text-destructive-text border-transparent";
const MUTED_BADGE_CLASS = "bg-muted text-muted-foreground border-transparent";

type StorageSummary = {
  labelKey: "hints.storageLocal" | "hints.storageS3" | "hints.storageAzure";
  configured: boolean;
};

const RECENT_ACTIVITY_LIMIT = 5;

function describeStorage(storageView: StorageSettingsView): StorageSummary {
  let labelKey: StorageSummary["labelKey"] = "hints.storageLocal";
  if (storageView.provider === "s3") {
    labelKey = "hints.storageS3";
  } else if (storageView.provider === "azure") {
    labelKey = "hints.storageAzure";
  }

  let configured = true;
  if (storageView.provider === "s3") {
    configured = Boolean(
      storageView.s3Bucket &&
      storageView.s3Region &&
      storageView.s3AccessKeyId &&
      storageView.s3SecretConfigured,
    );
  } else if (storageView.provider === "azure") {
    configured = Boolean(
      storageView.azureContainerName &&
      storageView.azureConnectionStringConfigured,
    );
  }
  return { labelKey, configured };
}

export default async function AdminIndexPage() {
  const user = await requireUser();
  const permissions = user.permissions;
  const translate = await getTranslations("Admin.home");
  const translateNav = await getTranslations("Shell.admin");
  const translateAudit = await getTranslations();
  const formatter = await getFormatter();

  const accessibleGroups = listAccessibleAdminGroups(permissions);
  if (accessibleGroups.length === 0) {
    redirect(resolveLandingPath(permissions));
  }

  function canAccessSection(href: string): boolean {
    const section = findAdminSectionByHref(href);
    return section ? canAccessAdminSection(permissions, section) : false;
  }

  const canAudit = hasPermission(permissions, PERMISSIONS.AUDIT_VIEW);
  const canHealth = canAccessSection("/admin/health");
  const canAppearance = canAccessSection("/admin/appearance");
  const canEmail = canAccessSection("/admin/email");
  const canScoring = canAccessSection("/admin/scoring");
  const canScheduling = canAccessSection("/admin/scheduling");
  const canStorage = canAccessSection("/admin/storage");
  const canApi = canAccessSection("/admin/api");
  const canWebhooks = canAccessSection("/admin/webhooks");
  const canTemplates = canAccessSection("/admin/templates");
  const canEmailTracking = canAccessSection("/admin/email-tracking");
  const canSignIn = canAccessSection("/admin/sign-in");
  const canRateLimits = canAccessSection("/admin/rate-limits");
  const canTrustCenter = hasPermission(
    permissions,
    PERMISSIONS.TRUSTCENTER_MANAGE,
  );

  const [
    organization,
    appearance,
    emailSettings,
    emailTemplates,
    ssoSettings,
    ssoSecrets,
    assessmentSettings,
    emailLogRetention,
    auditRetention,
    rescorePending,
    cronSettings,
    cronLastRunRow,
    storageView,
    apiEnabled,
    apiKeys,
    webhookEndpoints,
    trustCenterSettings,
    auditResult,
    databaseOk,
  ] = await Promise.all([
    getOrganizationSettings(),
    canAppearance ? getAppearanceSettings() : Promise.resolve(null),
    canEmail ? getEmailSettings() : Promise.resolve(null),
    canTemplates ? getEmailTemplateSettings() : Promise.resolve(null),
    canSignIn ? getSsoSettings() : Promise.resolve(null),
    canSignIn ? getSsoSecretConfigured() : Promise.resolve(null),
    canRateLimits ? getAssessmentSettings() : Promise.resolve(null),
    canEmailTracking ? getEmailLogRetention() : Promise.resolve(null),
    canAudit ? getAuditRetention() : Promise.resolve(null),
    canScoring ? getScoringRescorePending() : Promise.resolve(false),
    canHealth || canScheduling ? getCronSettings() : Promise.resolve(null),
    canHealth ? getAppSettingRow("cron.lastRun") : Promise.resolve(null),
    canHealth || canStorage ? getStorageSettingsView() : Promise.resolve(null),
    canApi ? getApiEnabled() : Promise.resolve(false),
    canApi ? listApiKeysForAdmin() : Promise.resolve([]),
    canWebhooks ? listWebhookEndpoints() : Promise.resolve([]),
    canTrustCenter
      ? getTrustCenterSettings()
      : Promise.resolve<{ enabled: boolean } | null>(null),
    canAudit
      ? listAuditLogs({ page: 1, pageSize: RECENT_ACTIVITY_LIMIT })
      : Promise.resolve(null),
    canHealth
      ? pingDatabase()
          .then(() => true)
          .catch(() => false)
      : Promise.resolve(false),
  ]);

  const now = new Date();
  const activeApiKeyCount = apiKeys.filter(
    (key) => !key.disabled && (key.expiresAt === null || key.expiresAt > now),
  ).length;
  const enabledWebhookCount = webhookEndpoints.filter(
    (endpoint) => endpoint.enabled,
  ).length;
  const smtpConfigured = (emailSettings?.smtpHost.trim().length ?? 0) > 0;
  const logoUploaded = Boolean(appearance?.logoKey);
  const storageSummary = storageView ? describeStorage(storageView) : null;
  const customisedTemplateCount = emailTemplates
    ? countCustomisedEmailTemplates(emailTemplates)
    : 0;
  let configuredSsoProviderCount = 0;
  if (ssoSettings && ssoSecrets) {
    configuredSsoProviderCount = countConfiguredSsoProviders(
      ssoSettings,
      ssoSecrets,
      { entraIdTenantPinned: getEntraIdTenantIssuerFromEnv() !== null },
    );
  }

  const hintMap = new Map<
    string,
    { text: string; tone: AdminHomeDirectoryHintTone }
  >();
  if (canAccessSection("/admin/general")) {
    hintMap.set("/admin/general", {
      text: organization.name,
      tone: "muted",
    });
  }
  if (appearance) {
    hintMap.set("/admin/appearance", {
      text: translate(
        logoUploaded ? "hints.logoUploaded" : "hints.logoMissing",
      ),
      tone: logoUploaded ? "ok" : "muted",
    });
  }
  if (emailSettings) {
    hintMap.set("/admin/email", {
      text: translate(
        smtpConfigured ? "hints.smtpConfigured" : "hints.smtpMissing",
      ),
      tone: smtpConfigured ? "ok" : "warn",
    });
  }
  if (canTemplates && emailTemplates) {
    const hasCustomisations = customisedTemplateCount > 0;
    hintMap.set("/admin/templates", {
      text: hasCustomisations
        ? translate("hints.templatesCustomised", {
            count: customisedTemplateCount,
          })
        : translate("hints.templatesDefault"),
      tone: hasCustomisations ? "ok" : "muted",
    });
  }
  if (canSignIn && ssoSettings) {
    const hasSsoProviders = configuredSsoProviderCount > 0;
    hintMap.set("/admin/sign-in", {
      text: hasSsoProviders
        ? translate("hints.ssoProviders", {
            count: configuredSsoProviderCount,
          })
        : translate("hints.ssoNone"),
      tone: hasSsoProviders ? "ok" : "muted",
    });
  }
  if (canRateLimits && assessmentSettings) {
    hintMap.set("/admin/rate-limits", {
      text: translate("hints.rateLimits", {
        portal: assessmentSettings.portalPageLoadsPerMin,
        login: assessmentSettings.loginRateLimitPerMin,
      }),
      tone: "muted",
    });
  }
  if (canEmailTracking && emailLogRetention !== null) {
    hintMap.set("/admin/email-tracking", {
      text: translate(
        emailLogRetention > 0
          ? "hints.retentionDays"
          : "hints.retentionIndefinite",
        { days: emailLogRetention },
      ),
      tone: "muted",
    });
  }
  if (canAudit && auditRetention !== null) {
    hintMap.set("/admin/audit", {
      text: translate(
        auditRetention > 0
          ? "hints.retentionDays"
          : "hints.retentionIndefinite",
        { days: auditRetention },
      ),
      tone: "muted",
    });
  }
  if (canScoring) {
    hintMap.set("/admin/scoring", {
      text: translate(
        rescorePending ? "hints.rescorePending" : "hints.scoringCurrent",
      ),
      tone: rescorePending ? "warn" : "ok",
    });
  }
  if (cronSettings && canScheduling) {
    const schedulerEnabled = cronSettings.internalSchedulerEnabled;
    hintMap.set("/admin/scheduling", {
      text: translate(
        schedulerEnabled ? "hints.schedulerOn" : "hints.schedulerOff",
      ),
      tone: schedulerEnabled ? "ok" : "warn",
    });
  }
  if (storageSummary) {
    hintMap.set("/admin/storage", {
      text: storageSummary.configured
        ? translate(storageSummary.labelKey)
        : translate("hints.storageIncomplete"),
      tone: storageSummary.configured ? "ok" : "warn",
    });
  }
  if (canApi) {
    if (apiEnabled) {
      hintMap.set("/admin/api", {
        text: translate("hints.apiKeys", { count: activeApiKeyCount }),
        tone: activeApiKeyCount > 0 ? "ok" : "muted",
      });
    } else {
      hintMap.set("/admin/api", {
        text: translate("hints.apiDisabled"),
        tone: "muted",
      });
    }
  }
  if (canWebhooks) {
    hintMap.set("/admin/webhooks", {
      text:
        enabledWebhookCount > 0
          ? translate("hints.webhooksActive", { count: enabledWebhookCount })
          : translate("hints.webhooksNone"),
      tone: enabledWebhookCount > 0 ? "ok" : "muted",
    });
  }
  if (canHealth) {
    hintMap.set("/admin/health", {
      text: translate(databaseOk ? "hints.dbOk" : "hints.dbError"),
      tone: databaseOk ? "ok" : "warn",
    });
  }

  const directoryGroups: AdminHomeDirectoryGroup[] = accessibleGroups.map(
    (group) => ({
      key: group.key,
      label: translateNav(`groups.${group.key}`),
      sections: group.sections.map((section) => {
        const hint = hintMap.get(section.href);
        return {
          href: section.href,
          label: translateNav(`sections.${section.key}`),
          hint: hint?.text,
          hintTone: hint?.tone,
          keywords: section.keywords,
        };
      }),
    }),
  );

  const checklistItems = buildSetupChecklist({
    organizationName: organization.name,
    supportEmail: organization.supportEmail,
    logoUploaded,
    smtpConfigured,
    apiEnabled,
    activeApiKeyCount,
    enabledWebhookCount,
    trustCenterEnabled: trustCenterSettings?.enabled ?? false,
  }).filter((item) => canAccessSetupChecklistItem(permissions, item));
  const checklistDone = checklistItems.filter((item) => item.done).length;

  let lastRunLabel = translate("health.neverRun");
  const rawLastRun =
    cronLastRunRow && typeof cronLastRunRow.value === "string"
      ? cronLastRunRow.value
      : null;
  const lastRunDate = parseSchedulerTimestamp(rawLastRun);
  if (lastRunDate) {
    lastRunLabel = translate("health.lastRun", {
      time: formatter.dateTime(lastRunDate, {
        dateStyle: "medium",
        timeStyle: "short",
      }),
    });
  }

  const healthRows: HealthRow[] = [];
  if (canHealth) {
    healthRows.push({
      key: "database",
      icon: Database,
      label: translate("health.database"),
      badgeLabel: translate(databaseOk ? "health.ok" : "health.error"),
      badgeClassName: databaseOk ? SUCCESS_BADGE_CLASS : ERROR_BADGE_CLASS,
    });
  }
  if (storageSummary) {
    healthRows.push({
      key: "storage",
      icon: HardDrive,
      label: translate("health.storage"),
      detail: translate(storageSummary.labelKey),
      badgeLabel: translate(
        storageSummary.configured ? "health.configured" : "health.incomplete",
      ),
      badgeClassName: storageSummary.configured
        ? SUCCESS_BADGE_CLASS
        : WARNING_BADGE_CLASS,
    });
  }
  if (cronSettings) {
    const schedulerEnabled = cronSettings.internalSchedulerEnabled;
    healthRows.push({
      key: "scheduler",
      icon: CalendarClock,
      label: translate("health.scheduler"),
      detail: lastRunLabel,
      badgeLabel: translate(
        schedulerEnabled ? "health.schedulerOn" : "health.schedulerOff",
      ),
      badgeClassName: schedulerEnabled
        ? SUCCESS_BADGE_CLASS
        : MUTED_BADGE_CLASS,
    });
  }
  if (emailSettings) {
    healthRows.push({
      key: "email",
      icon: Mail,
      label: translate("health.email"),
      badgeLabel: translate(
        smtpConfigured ? "health.configured" : "health.notConfigured",
      ),
      badgeClassName: smtpConfigured
        ? SUCCESS_BADGE_CLASS
        : WARNING_BADGE_CLASS,
    });
  }

  const hasChecklistCard = checklistItems.length > 0;
  const hasHealthCard = canHealth && healthRows.length > 0;
  const sideCardCount = Number(hasChecklistCard) + Number(hasHealthCard);
  const activityFullWidth = sideCardCount % 2 === 0;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        icon={Settings}
        title={translate("title")}
        description={translate("subtitle")}
        actions={
          <>
            {canAudit ? (
              <Button asChild variant="outline" size="sm">
                <Link href="/admin/audit">
                  <ScrollText aria-hidden="true" className="size-4" />
                  {translate("actions.audit")}
                </Link>
              </Button>
            ) : null}
            {canHealth ? (
              <Button asChild variant="outline" size="sm">
                <Link href="/admin/health">
                  <HeartPulse aria-hidden="true" className="size-4" />
                  {translate("actions.health")}
                </Link>
              </Button>
            ) : null}
          </>
        }
      />

      <AdminHomeDirectory groups={directoryGroups} />

      <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
        {hasChecklistCard ? (
          <SectionCard
            title={translate("checklist.title")}
            description={translate("checklist.description")}
            actions={
              <Badge variant="secondary" className="tabular-nums">
                {translate("checklist.progress", {
                  done: checklistDone,
                  total: checklistItems.length,
                })}
              </Badge>
            }
          >
            <ul className="divide-border/60 divide-y">
              {checklistItems.map((item) => (
                <li key={item.id}>
                  <Link
                    href={item.href}
                    className="focus-visible:ring-ring/50 group flex items-start justify-between gap-3 rounded-md py-2.5 outline-none focus-visible:ring-2"
                  >
                    <span className="flex min-w-0 items-start gap-3">
                      {item.done ? (
                        <CheckCircle2
                          aria-hidden="true"
                          className="text-success-text mt-0.5 size-4 shrink-0"
                        />
                      ) : (
                        <Circle
                          aria-hidden="true"
                          className="text-muted-foreground mt-0.5 size-4 shrink-0"
                        />
                      )}
                      <span className="min-w-0">
                        <span className="block text-sm font-medium">
                          {translate(`checklist.items.${item.id}`)}
                        </span>
                        <span className="text-muted-foreground block text-xs">
                          {translate(`checklist.itemHints.${item.id}`)}
                        </span>
                      </span>
                    </span>
                    <span className="flex shrink-0 items-center gap-2">
                      <Badge
                        variant="secondary"
                        className={cn(
                          "text-xs",
                          item.done &&
                            "bg-success/10 text-success-text border-transparent",
                        )}
                      >
                        {translate(
                          item.done ? "checklist.done" : "checklist.todo",
                        )}
                      </Badge>
                      <ChevronRight
                        aria-hidden="true"
                        className="text-muted-foreground size-4 rtl:rotate-180"
                      />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </SectionCard>
        ) : null}

        {hasHealthCard ? (
          <SectionCard title={translate("health.title")}>
            <ul className="divide-border/60 divide-y text-sm">
              {healthRows.map((row) => {
                const RowIcon = row.icon;
                return (
                  <li
                    key={row.key}
                    className="flex items-start justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <RowIcon
                        aria-hidden="true"
                        className="text-muted-foreground size-4 shrink-0"
                      />
                      <span className="min-w-0">
                        <span className="block">{row.label}</span>
                        {row.detail ? (
                          <span className="text-muted-foreground block text-xs tabular-nums">
                            {row.detail}
                          </span>
                        ) : null}
                      </span>
                    </span>
                    <Badge
                      variant="secondary"
                      className={cn("text-xs", row.badgeClassName)}
                    >
                      {row.badgeLabel}
                    </Badge>
                  </li>
                );
              })}
            </ul>
          </SectionCard>
        ) : null}

        {canAudit && auditResult ? (
          <SectionCard
            className={activityFullWidth ? "lg:col-span-2" : undefined}
            title={translate("activity.title")}
            actions={
              <Button asChild variant="ghost" size="sm">
                <Link href="/admin/audit">
                  {translate("activity.view")}
                  <ChevronRight
                    aria-hidden="true"
                    className="size-4 rtl:rotate-180"
                  />
                </Link>
              </Button>
            }
          >
            {auditResult.entries.length === 0 ? (
              <p className="text-muted-foreground text-sm">
                {translate("activity.empty")}
              </p>
            ) : (
              <ul className="divide-border/60 divide-y">
                {auditResult.entries.map((entry) => {
                  const entityLabel = entry.entityName ?? entry.entityType;
                  return (
                    <li
                      key={entry.id}
                      className="flex flex-col gap-0.5 py-2.5 first:pt-0 last:pb-0"
                    >
                      <span className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-sm font-medium" dir="auto">
                          {auditActionLabel(entry.action, translateAudit)}
                        </span>
                        <span className="text-muted-foreground text-xs tabular-nums">
                          {formatter.relativeTime(entry.createdAt, now)}
                        </span>
                      </span>
                      <span className="text-muted-foreground text-xs">
                        <span dir="auto">{entry.user.name}</span>
                        {entityLabel ? (
                          <>
                            {" · "}
                            <span dir="auto">{entityLabel}</span>
                          </>
                        ) : null}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </SectionCard>
        ) : null}
      </div>
    </div>
  );
}
