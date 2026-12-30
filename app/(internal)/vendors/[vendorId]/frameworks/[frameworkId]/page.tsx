import { coerceSearchParams, type RawSearchParams } from "@/lib/search-params";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  CalendarClock,
  CheckCircle2,
  ChevronRight,
  Download,
  Target,
} from "lucide-react";
import { getFormatter, getTranslations } from "next-intl/server";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { ComplianceRadar } from "@/components/compliance-radar";
import { DomainComparisonCard } from "@/components/domain-comparison-card";
import { EmptyState } from "@/components/empty-state";
import { FrameworkComplianceView } from "@/components/framework-compliance-view";
import { InfoCallout } from "@/components/info-callout";
import { PageHeader } from "@/components/page-header";
import { PendingLink } from "@/components/pending-link";
import { SectionCard } from "@/components/section-card";
import { StackedProgressBar } from "@/components/progress-bar";
import { requirePermission } from "@/lib/auth";
import { generateGatedMetadataTitle } from "@/lib/page-metadata";
import { PERMISSIONS, hasPermission } from "@/lib/permissions";
import { ragBand, selectLargestGapDomain } from "@/lib/dashboard-insights";
import { getVendorDomainRadar, getVendorHeatmap } from "@/lib/db/compliance";
import { getFramework } from "@/lib/db/frameworks";
import { getVendorName } from "@/lib/db/vendors";
import { getScoringSettings } from "@/lib/settings";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

type HeatmapPageProps = {
  params: Promise<{ vendorId: string; frameworkId: string }>;
  searchParams: Promise<RawSearchParams>;
};

const STATUS_BADGE_CLASSES: Record<string, string> = {
  green: "bg-[var(--rag-green)]/10 text-[var(--rag-green-text)]",
  amber: "bg-[var(--rag-amber)]/10 text-[var(--rag-amber-text)]",
  red: "bg-[var(--rag-red)]/10 text-[var(--rag-red-text)]",
  none: "bg-muted text-muted-foreground border border-dashed border-border",
};

const STATUS_BAR_CLASSES: Record<string, string> = {
  green: "bg-[var(--rag-green)]",
  amber: "bg-[var(--rag-amber)]",
  red: "bg-[var(--rag-red)]",
  none: "bg-muted-foreground/30",
};

function FrameworkMetricCard({
  icon,
  label,
  value,
  note,
  tone = "accent",
}: {
  icon: ReactNode;
  label: string;
  value: string;
  note?: string;
  tone?: "accent" | "success" | "warning" | "danger" | "info";
}) {
  const toneClasses = {
    accent: "bg-primary/10 text-primary-text",
    success: "bg-success/10 text-success-text",
    warning: "bg-warning/10 text-warning-text",
    danger: "bg-destructive/10 text-destructive-text",
    info: "bg-info/10 text-info-text",
  } as const;

  return (
    <div className="border-border/60 bg-card flex items-start gap-3 rounded-xl border p-5 shadow-sm">
      <div
        className={cn(
          "grid size-9 shrink-0 place-items-center rounded-lg",
          toneClasses[tone],
        )}
      >
        {icon}
      </div>
      <div className="min-w-0 flex-1">
        <p className="font-subtext text-2xl leading-tight font-bold tabular-nums">
          {value}
        </p>
        <p className="font-subtext text-muted-foreground tracking-label text-xs font-bold uppercase">
          {label}
        </p>
        {note ? <p className="text-muted-foreground text-xs">{note}</p> : null}
      </div>
    </div>
  );
}

export async function generateMetadata({
  params,
}: HeatmapPageProps): Promise<Metadata> {
  return generateGatedMetadataTitle({
    permissions: [PERMISSIONS.VENDORS_VIEW, PERMISSIONS.ASSESSMENTS_VIEW],
    namespace: "Frameworks.heatmap",
    notFoundKey: "metadataNotFound",
    load: async () => {
      const { vendorId } = await params;
      return getVendorName(vendorId);
    },
    formatTitle: (vendor, translations) =>
      translations("metadataTitle", { name: vendor.name }),
  });
}

export default async function VendorHeatmapPage({
  params,
  searchParams,
}: HeatmapPageProps) {
  const user = await requirePermission(PERMISSIONS.VENDORS_VIEW);
  await requirePermission(PERMISSIONS.ASSESSMENTS_VIEW);
  const canViewFrameworks = hasPermission(
    user.permissions,
    PERMISSIONS.FRAMEWORKS_VIEW,
  );
  const canViewAssessments = hasPermission(
    user.permissions,
    PERMISSIONS.ASSESSMENTS_VIEW,
  );
  const translations = await getTranslations("Frameworks.heatmap");
  const bandTranslations = await getTranslations("Dashboard.charts.rag");
  const formatter = await getFormatter();
  const { vendorId, frameworkId } = await params;
  const searchParameters = coerceSearchParams(await searchParams);
  const returnTab = searchParameters.tab ?? "";
  const vendorBackParam = searchParameters.back
    ? `&back=${encodeURIComponent(searchParameters.back)}`
    : "";

  const [vendor, framework, controls, radar, scoringSettings] =
    await Promise.all([
      getVendorName(vendorId),
      getFramework(frameworkId),
      getVendorHeatmap(vendorId, frameworkId),
      getVendorDomainRadar(vendorId, frameworkId),
      getScoringSettings(),
    ]);
  if (!vendor || !framework) {
    notFound();
  }

  const thresholds = scoringSettings.ragThresholds;
  const complianceHref = `/vendors/${vendorId}?tab=compliance${vendorBackParam}`;
  const frameworkReturnHref = `/vendors/${vendorId}/frameworks/${frameworkId}?tab=${returnTab || "compliance"}${vendorBackParam}`;

  const grouped = new Map<string, typeof controls>();
  for (const control of controls) {
    const domainControls = grouped.get(control.domain) ?? [];
    domainControls.push(control);
    grouped.set(control.domain, domainControls);
  }

  const statusCounts = {
    green: controls.filter((control) => control.rag === "green").length,
    amber: controls.filter((control) => control.rag === "amber").length,
    red: controls.filter((control) => control.rag === "red").length,
    none: controls.filter((control) => control.rag === "none").length,
  };
  const statuses = ["green", "amber", "red", "none"] as const;
  const totalControls = controls.length;
  const assessedControls =
    statusCounts.green + statusCounts.amber + statusCounts.red;
  const gaps = statusCounts.red;

  const controlCountByDomain = new Map<string, number>();
  for (const control of controls) {
    controlCountByDomain.set(
      control.domain,
      (controlCountByDomain.get(control.domain) ?? 0) + 1,
    );
  }
  let weightedScore = 0;
  let scoreWeight = 0;
  for (const domain of radar.domains) {
    const weight = Math.max(1, controlCountByDomain.get(domain.domain) ?? 0);
    weightedScore += domain.currentRatio * weight;
    scoreWeight += weight;
  }
  const frameworkRatio = scoreWeight > 0 ? weightedScore / scoreWeight : null;
  const frameworkBand = ragBand(frameworkRatio, thresholds);

  const sharedResponsibilityControls = controls.filter(
    (control) => control.isSharedResponsibility,
  ).length;
  const largestGapDomain = selectLargestGapDomain(radar.domains);
  const largestGapBand = largestGapDomain
    ? ragBand(largestGapDomain.currentRatio, thresholds)
    : "unscored";
  const largestGapPercent = largestGapDomain
    ? formatter.number(largestGapDomain.currentRatio, {
        style: "percent",
        maximumFractionDigits: 0,
      })
    : null;

  const statusLabel = (rag: string) => {
    if (rag === "green") return translations("statusCompliant");
    if (rag === "amber") return translations("statusPartial");
    if (rag === "red") return translations("statusGap");
    return translations("statusUnassessed");
  };

  return (
    <div className="flex w-full flex-col gap-6">
      <Breadcrumbs
        segments={[
          {
            label: translations("breadcrumbs"),
            href: "/vendors",
          },
          {
            label: vendor.name,
            href: `/vendors/${vendorId}?tab=${returnTab || "compliance"}${vendorBackParam}`,
          },
          { label: `${framework.name} ${framework.version}` },
        ]}
      />
      <PageHeader
        icon={Target}
        title={`${framework.name} ${framework.version}`}
        description={translations("scopeSubtitle", { vendor: vendor.name })}
        meta={
          radar.assessment
            ? `${radar.assessment.title} · ${formatter.dateTime(
                radar.assessment.date,
                {
                  day: "2-digit",
                  month: "short",
                  year: "numeric",
                  timeZone: "UTC",
                },
              )}`
            : translations("noAssessmentScope")
        }
        actions={
          <>
            <Button asChild variant="outline" size="sm">
              <Link href={complianceHref}>
                <ArrowLeft
                  aria-hidden="true"
                  className="size-4 rtl:rotate-180"
                />
                {translations("backToCompliance")}
              </Link>
            </Button>
            {controls.length > 0 && canViewAssessments ? (
              <Button asChild variant="outline" size="sm">
                <PendingLink
                  href={`/api/vendors/${vendorId}/frameworks/${frameworkId}/report`}
                  pendingLabel={translations("preparingReport")}
                >
                  <Download aria-hidden="true" className="size-4" />
                  {translations("downloadReport")}
                </PendingLink>
              </Button>
            ) : null}
          </>
        }
      />

      {controls.length === 0 ? (
        <EmptyState
          compact
          icon="assessments"
          title={translations("emptyTitle")}
          description={translations("emptyDescription")}
        />
      ) : (
        <div className="flex flex-col gap-6">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <FrameworkMetricCard
              icon={<Target aria-hidden="true" className="size-4" />}
              label={translations("frameworkCompliance")}
              value={
                frameworkRatio !== null
                  ? formatter.number(frameworkRatio, {
                      style: "percent",
                      maximumFractionDigits: 0,
                    })
                  : "—"
              }
              note={
                frameworkRatio !== null
                  ? bandTranslations(frameworkBand)
                  : translations("statusUnassessed")
              }
              tone="accent"
            />
            <FrameworkMetricCard
              icon={<AlertTriangle aria-hidden="true" className="size-4" />}
              label={translations("gaps")}
              value={String(gaps)}
              note={translations("gapsNote")}
              tone={gaps > 0 ? "danger" : "success"}
            />
            <FrameworkMetricCard
              icon={<CheckCircle2 aria-hidden="true" className="size-4" />}
              label={translations("assessedControls")}
              value={`${assessedControls} / ${totalControls}`}
              note={`${statusCounts.none} ${translations("statusUnassessed")}`}
              tone="success"
            />
            <FrameworkMetricCard
              icon={<CalendarClock aria-hidden="true" className="size-4" />}
              label={translations("latestAssessment")}
              value={
                radar.assessment
                  ? formatter.dateTime(radar.assessment.date, {
                      day: "2-digit",
                      month: "short",
                      year: "numeric",
                      timeZone: "UTC",
                    })
                  : "—"
              }
              note={
                radar.assessment?.title ?? translations("noAssessmentScope")
              }
              tone="info"
            />
          </div>

          <InfoCallout title={translations("howToReadTitle")}>
            {translations("methodNote")}
          </InfoCallout>

          <div className="grid gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(280px,0.8fr)] lg:items-start">
            <FrameworkComplianceView
              labels={{
                comparison: translations("viewComparison"),
                radar: translations("viewRadar"),
                groupLabel: translations("viewGroupLabel"),
              }}
              comparison={
                <DomainComparisonCard
                  points={radar.domains}
                  thresholds={thresholds}
                />
              }
              radar={
                <ComplianceRadar
                  data={radar.domains}
                  hasPrevious={radar.hasPrevious}
                  thresholds={thresholds}
                />
              }
            />

            <SectionCard
              title={translations("statusTitle")}
              description={translations("statusDescription")}
            >
              <div className="flex flex-col gap-4">
                <StackedProgressBar
                  label={translations("statusAria")}
                  segments={statuses.map((status) => ({
                    key: status,
                    value: statusCounts[status],
                    className: STATUS_BAR_CLASSES[status],
                  }))}
                />
                <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
                  {statuses.map((status) => (
                    <div
                      key={status}
                      className="flex items-center justify-between gap-2"
                    >
                      <dt className="text-muted-foreground flex items-center gap-1.5">
                        <span
                          aria-hidden="true"
                          className={cn(
                            "size-2 shrink-0 rounded-full",
                            STATUS_BAR_CLASSES[status],
                          )}
                        />
                        {statusLabel(status)}
                      </dt>
                      <dd className="m-0 font-semibold tabular-nums">
                        {statusCounts[status]}
                      </dd>
                    </div>
                  ))}
                </dl>
                <p className="text-muted-foreground text-xs leading-relaxed">
                  {translations("thresholdNote", {
                    green: Math.round(thresholds.green * 100),
                    amber: Math.round(thresholds.amber * 100),
                  })}
                </p>
                <div className="border-border/60 flex flex-col gap-3 border-t pt-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium">
                        {translations("sharedResponsibilityControls")}
                      </p>
                      <p className="text-muted-foreground text-xs">
                        {translations("sharedResponsibilityDescription")}
                      </p>
                    </div>
                    <span className="shrink-0 text-sm font-semibold tabular-nums">
                      {sharedResponsibilityControls}
                    </span>
                  </div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium">
                        {translations("largestGapDomain")}
                      </p>
                      <p className="text-muted-foreground text-xs break-words">
                        {largestGapDomain && largestGapPercent
                          ? `${largestGapDomain.domain} · ${largestGapPercent}`
                          : translations("largestGapEmpty")}
                      </p>
                    </div>
                    {largestGapDomain && largestGapPercent ? (
                      <Badge
                        variant="secondary"
                        className={cn(
                          "shrink-0 tabular-nums",
                          STATUS_BADGE_CLASSES[largestGapBand] ??
                            STATUS_BADGE_CLASSES.none,
                        )}
                      >
                        {largestGapPercent}
                      </Badge>
                    ) : null}
                  </div>
                  <InfoCallout tone="neutral">
                    {translations("unmappedNote", {
                      status: translations("statusUnassessed"),
                    })}
                  </InfoCallout>
                </div>
              </div>
            </SectionCard>
          </div>

          <SectionCard
            title={translations("controlsTitle")}
            description={translations("controlsDescription")}
            actions={
              <div className="flex flex-wrap items-center gap-1.5">
                {statuses.map((status) => (
                  <Badge
                    key={status}
                    variant="secondary"
                    className={STATUS_BADGE_CLASSES[status]}
                  >
                    {statusLabel(status)}
                  </Badge>
                ))}
              </div>
            }
          >
            <div className="flex flex-col gap-6">
              {[...grouped.entries()].map(([domain, domainControls]) => {
                const domainPoint = radar.domains.find(
                  (point) => point.domain === domain,
                );
                return (
                  <div key={domain} className="flex flex-col gap-2">
                    <div className="border-border/60 flex flex-wrap items-baseline justify-between gap-2 border-b pb-2">
                      <h3 className="text-sm font-semibold">{domain}</h3>
                      <span className="text-muted-foreground text-xs tabular-nums">
                        {translations("domainMeta", {
                          count: domainControls.length,
                          percent:
                            domainPoint !== undefined
                              ? formatter.number(domainPoint.currentRatio, {
                                  style: "percent",
                                  maximumFractionDigits: 0,
                                })
                              : "—",
                        })}
                      </span>
                    </div>
                    <div className="flex flex-col divide-y">
                      {domainControls.map((control) => {
                        const rowContent = (
                          <>
                            <Badge
                              variant="outline"
                              className="pointer-events-none shrink-0 font-mono text-xs"
                            >
                              {control.code}
                            </Badge>
                            <span className="min-w-0 flex-1 text-sm break-words">
                              {control.title}
                            </span>
                            <Badge
                              variant="secondary"
                              className={cn(
                                "pointer-events-none",
                                STATUS_BADGE_CLASSES[control.rag] ??
                                  STATUS_BADGE_CLASSES.none,
                              )}
                            >
                              {statusLabel(control.rag)}
                            </Badge>
                            <Badge
                              variant="secondary"
                              className={cn(
                                "pointer-events-none w-12 shrink-0 justify-center tabular-nums",
                                STATUS_BADGE_CLASSES[control.rag] ??
                                  STATUS_BADGE_CLASSES.none,
                              )}
                            >
                              {control.rag === "none"
                                ? "—"
                                : formatter.number(control.complianceRatio, {
                                    style: "percent",
                                    maximumFractionDigits: 0,
                                  })}
                            </Badge>
                            {canViewFrameworks ? (
                              <ChevronRight
                                aria-hidden="true"
                                className="text-muted-foreground size-4 shrink-0 rtl:rotate-180"
                              />
                            ) : null}
                          </>
                        );
                        const rowClassName =
                          "flex flex-wrap items-center gap-3 rounded-md px-2 py-3";
                        if (!canViewFrameworks) {
                          return (
                            <div key={control.id} className={rowClassName}>
                              {rowContent}
                            </div>
                          );
                        }
                        const controlHref = `/frameworks/${frameworkId}/controls/${control.id}?back=${encodeURIComponent(frameworkReturnHref)}`;
                        return (
                          <Link
                            key={control.id}
                            href={controlHref}
                            className={cn(
                              rowClassName,
                              "hover:bg-accent/40 transition-colors",
                            )}
                          >
                            {rowContent}
                          </Link>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </SectionCard>
        </div>
      )}
    </div>
  );
}
