import { coerceSearchParams, type RawSearchParams } from "@/lib/search-params";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import {
  AlertTriangle,
  Building2,
  CalendarClock,
  ChevronRight,
  ClipboardCheck,
  Columns2,
  Download,
  FileDown,
  Pencil,
  Plus,
  ShieldCheck,
  Target,
} from "lucide-react";
import { getFormatter, getTranslations } from "next-intl/server";
import { cache, type ReactNode } from "react";

import { Breadcrumbs } from "@/components/breadcrumbs";
import { PageHeader } from "@/components/page-header";
import { ScoreBadge } from "@/components/score-badge";
import { ScoreRing } from "@/components/score-ring";
import { SectionCard } from "@/components/section-card";
import { VendorRiskTrendChart } from "@/components/vendor-risk-trend-chart";
import { VendorTimeline } from "@/components/vendor-timeline";
import { VendorTierBadge } from "@/components/vendor-tier-badge";
import { AssessmentStatusBadge } from "@/components/assessment-status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ActionGroup } from "@/components/action-group";
import { CertificationsManager } from "@/components/certifications-manager";
import { CustomerResponsibilityManager } from "@/components/customer-responsibility-manager";
import { EmptyState } from "@/components/empty-state";
import { FlashToast } from "@/components/flash-toast";
import { InfoCallout } from "@/components/info-callout";
import { ProgressBar, StackedProgressBar } from "@/components/progress-bar";
import { ScoreStatCard } from "@/components/stat-card";
import { VendorActionsMenu } from "@/components/vendor-actions-menu";
import { requirePermission } from "@/lib/auth";
import { generateGatedMetadataTitle } from "@/lib/page-metadata";
import { PERMISSIONS, hasPermission } from "@/lib/permissions";
import {
  listAttachmentsForEntities,
  listVendorCertifications,
} from "@/lib/db/certifications";
import {
  getVendorFrameworkSummaries,
  getVendorProfile,
} from "@/lib/db/compliance";
import { getVendorOpenFindingsPreview, listFindings } from "@/lib/db/findings";
import {
  listFrameworks,
  listFrameworksWithSharedControls,
} from "@/lib/db/frameworks";
import {
  countAssessmentsForVendor,
  getVendorForPage,
  getVendorName,
  listVendorAttachments,
} from "@/lib/db/vendors";
import { getCustomerResponsibilityCompliance } from "@/lib/db/customer-responsibility";
import { buildVendorTimeline } from "@/lib/db/vendor-timeline";
import { TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { UrlTabs } from "@/components/url-tabs";
import { assessmentTimestamp } from "@/lib/latest-assessment";
import { resolveBackHref } from "@/lib/nav";
import { ragBand } from "@/lib/dashboard-insights";
import {
  SEVERITY_ICON_STYLES,
  SEVERITY_STYLES,
} from "@/lib/schemas/assessment";
import { isValidVendorWebsiteUrl } from "@/lib/schemas/vendor";
import { FindingBadges } from "@/components/finding-badges";
import { getScoringSettings } from "@/lib/settings";
import { cn, ragProgressClass, ragTintClass } from "@/lib/utils";
import {
  buildScoreTrendSeries,
  computeInherentRisk,
  countInProgressAssessments,
  getNextReviewDate,
  inherentRiskLevel,
  isContractRenewalOverdue,
} from "@/lib/vendor-detail";

const MAX_VENDOR_ASSESSMENTS = 10;
const MAX_OVERVIEW_ASSESSMENTS = 4;
const MAX_OVERVIEW_DOMAINS = 6;
const MAX_OVERVIEW_ACTIVITY = 4;

const KPI_GRID_CLASSES: Record<number, string> = {
  2: "lg:grid-cols-2",
  3: "lg:grid-cols-3",
  4: "lg:grid-cols-4",
};

const getVendorCached = cache(getVendorForPage);

type KpiTone = "accent" | "success" | "warning" | "danger" | "info";
const KPI_TONE_CLASSES: Record<KpiTone, string> = {
  accent: "bg-primary/10 text-primary-text",
  success: "bg-success/10 text-success-text",
  warning: "bg-warning/10 text-warning-text",
  danger: "bg-destructive/10 text-destructive-text",
  info: "bg-info/10 text-info-text",
};

function ProfileField({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="border-border/60 flex items-start justify-between gap-4 border-b py-2.5 text-sm last:border-b-0">
      <dt className="text-muted-foreground shrink-0 text-xs">{label}</dt>
      <dd className="m-0 min-w-0 text-end">{children}</dd>
    </div>
  );
}

function VendorKpiCard({
  icon,
  leading,
  label,
  value,
  note,
  tone = "accent",
}: {
  icon?: ReactNode;
  leading?: ReactNode;
  label: string;
  value?: string;
  note?: string;
  tone?: KpiTone;
}) {
  return (
    <div className="border-border/60 bg-card flex items-start gap-3 rounded-xl border p-5 shadow-sm">
      {leading ??
        (icon ? (
          <div
            className={cn(
              "grid size-9 shrink-0 place-items-center rounded-lg",
              KPI_TONE_CLASSES[tone],
            )}
          >
            {icon}
          </div>
        ) : null)}
      <div className="min-w-0 flex-1">
        {value ? (
          <p className="font-subtext text-2xl leading-tight font-bold tabular-nums">
            {value}
          </p>
        ) : null}
        <p
          className={cn(
            "font-subtext text-muted-foreground tracking-label text-xs font-bold uppercase",
            value && "mt-1",
          )}
        >
          {label}
        </p>
        {note ? <p className="text-muted-foreground text-xs">{note}</p> : null}
      </div>
    </div>
  );
}

export const dynamic = "force-dynamic";

type VendorDetailPageProps = {
  params: Promise<{ vendorId: string }>;
  searchParams: Promise<RawSearchParams>;
};

export async function generateMetadata({
  params,
}: VendorDetailPageProps): Promise<Metadata> {
  return generateGatedMetadataTitle({
    permissions: [PERMISSIONS.VENDORS_VIEW],
    namespace: "Vendors.detail",
    load: async () => {
      const { vendorId } = await params;
      return getVendorName(vendorId);
    },
    formatTitle: (vendor) => vendor.name,
  });
}

export default async function VendorDetailPage({
  params,
  searchParams,
}: VendorDetailPageProps) {
  const searchParameters = coerceSearchParams(await searchParams);
  const translations = await getTranslations("Vendors.detail");
  const vendorTranslations = await getTranslations("Vendors");
  const statsTranslations = await getTranslations("Vendors.stats");
  const customerResponsibilityTranslations = await getTranslations(
    "Vendors.customerResponsibility",
  );
  const bandTranslations = await getTranslations("Dashboard.charts.rag");
  const commonTranslations = await getTranslations("Common");
  const formTranslations = await getTranslations("Vendors.form");
  const timelineTranslations = await getTranslations("Vendors.timeline");
  const reportTranslations = await getTranslations("Reports");
  const dateFormatter = await getFormatter();
  const user = await requirePermission(PERMISSIONS.VENDORS_VIEW);
  const canEditVendor = hasPermission(
    user.permissions,
    PERMISSIONS.VENDORS_EDIT,
  );
  const canDeleteVendor = hasPermission(
    user.permissions,
    PERMISSIONS.VENDORS_DELETE,
  );
  const canCreateAssessment = hasPermission(
    user.permissions,
    PERMISSIONS.ASSESSMENTS_CREATE,
  );
  const canViewAssessments = hasPermission(
    user.permissions,
    PERMISSIONS.ASSESSMENTS_VIEW,
  );
  const { vendorId } = await params;
  const vendor = await getVendorCached(vendorId, canViewAssessments);
  if (!vendor) {
    notFound();
  }
  const deleteAssessmentCount =
    canDeleteVendor && !canViewAssessments
      ? await countAssessmentsForVendor(vendorId)
      : vendor.assessments.length;

  const [
    profile,
    frameworks,
    frameworkOptions,
    findingsResult,
    certifications,
    scoringSettings,
  ] = await Promise.all([
    canViewAssessments ? getVendorProfile(vendorId) : Promise.resolve(null),
    canViewAssessments ? listFrameworks() : Promise.resolve([]),
    listFrameworksWithSharedControls(),
    canViewAssessments
      ? listFindings({ vendorId })
      : Promise.resolve({
          findings: [],
          totalCount: 0,
          page: 1,
          pageSize: 20,
        }),
    listVendorCertifications(vendorId),
    getScoringSettings(),
  ]);
  const findings = findingsResult.findings;
  const totalFindings = findingsResult.totalCount;

  // Second parallel batch - these four are independent of each other.
  const [
    openFindingsPreview,
    responsibilityCompliance,
    frameworkSummaries,
    certificationAttachments,
    vendorAttachments,
  ] = await Promise.all([
    canViewAssessments
      ? getVendorOpenFindingsPreview(vendorId, 3)
      : Promise.resolve(null),
    getCustomerResponsibilityCompliance(vendorId),
    canViewAssessments && frameworks.length > 0
      ? getVendorFrameworkSummaries(
          vendorId,
          frameworks.map((framework) => ({
            id: framework.id,
            name: framework.name,
            version: framework.version,
          })),
        )
      : Promise.resolve([]),
    certifications.length > 0
      ? listAttachmentsForEntities(
          "VendorCertification",
          certifications.map((certification) => certification.id),
        )
      : Promise.resolve([]),
    listVendorAttachments(vendor.id),
  ]);

  const timeline = buildVendorTimeline(
    {
      vendorId,
      assessments: canViewAssessments
        ? vendor.assessments.map((assessment) => ({
            id: assessment.id,
            title: assessment.title,
            status: assessment.status,
            createdAt: assessment.createdAt,
            sentAt: assessment.sentAt,
            submittedAt: assessment.submittedAt,
          }))
        : [],
      findings: canViewAssessments
        ? findings.map((finding) => ({
            id: finding.id,
            title: finding.title,
            status: finding.status,
            createdAt: finding.createdAt,
            resolvedAt: finding.resolvedAt,
          }))
        : [],
      certifications: certifications.map((certification) => ({
        id: certification.id,
        name: certification.name,
        issuedDate: certification.issuedDate,
        expiresDate: certification.expiresDate,
        createdAt: certification.createdAt,
      })),
    },
    {
      translate: timelineTranslations,
      formatDate: (date) =>
        dateFormatter.dateTime(date, {
          day: "2-digit",
          month: "short",
          year: "numeric",
          timeZone: "UTC",
        }),
    },
  );
  const certificationViews = certifications.map((certification) => ({
    id: certification.id,
    name: certification.name,
    issuer: certification.issuer ?? "",
    issuedDate: certification.issuedDate
      ? certification.issuedDate.toISOString().slice(0, 10)
      : "",
    expiresDate: certification.expiresDate.toISOString().slice(0, 10),
    notes: certification.notes ?? "",
    frameworkName: certification.frameworkName ?? "",
  }));

  // Fetch attachments for all certifications on this vendor.
  const certificationAttachmentMap = new Map<
    string,
    { id: string; fileName: string; displayName: string | null }[]
  >();
  for (const attachment of certificationAttachments) {
    const attachmentsForCertification =
      certificationAttachmentMap.get(attachment.entityId) ?? [];
    attachmentsForCertification.push({
      id: attachment.id,
      fileName: attachment.fileName,
      displayName: attachment.displayName,
    });
    certificationAttachmentMap.set(
      attachment.entityId,
      attachmentsForCertification,
    );
  }

  const defaultTab = searchParameters.tab ?? "overview";
  const allowedTabs = [
    "overview",
    "compliance",
    "responsibilities",
    ...(canViewAssessments ? ["findings"] : []),
    ...(canViewAssessments ? ["assessments"] : []),
  ];
  const safeTab = allowedTabs.includes(defaultTab) ? defaultTab : "overview";
  const backQuery = searchParameters.back
    ? `&back=${encodeURIComponent(searchParameters.back)}`
    : "";
  const tabHref = (tab: string) =>
    `/vendors/${vendor.id}?tab=${tab}${backQuery}`;
  const openFindingsCount = openFindingsPreview?.openCount ?? 0;
  const timelinePreview = timeline.slice(0, MAX_OVERVIEW_ACTIVITY);
  const trendSeries = canViewAssessments
    ? buildScoreTrendSeries(profile?.history ?? [], vendor.assessments)
    : [];
  const inherentScore = computeInherentRisk(vendor);
  const inherentLevel = inherentRiskLevel(inherentScore);
  const now = new Date();
  const nextReviewDate = getNextReviewDate(vendor.assessments, now);
  const contractRenewalOverdue = isContractRenewalOverdue(
    vendor.contractRenewalDate,
    now,
  );
  const inProgressAssessments = countInProgressAssessments(vendor.assessments);
  const ragThresholds = scoringSettings.ragThresholds;
  const overallBand = ragBand(vendor.overallScore, ragThresholds);
  const sortedAssessments = [...vendor.assessments].sort(
    (first, second) => assessmentTimestamp(second) - assessmentTimestamp(first),
  );
  const domainComplianceFrameworks = frameworkSummaries
    .filter((framework) => framework.domains.length > 0)
    .map((framework) => ({
      frameworkId: framework.frameworkId,
      frameworkName: framework.frameworkName,
      frameworkVersion: framework.frameworkVersion,
      totalControlCount: framework.totalControlCount,
      domains: framework.domains.map((domain) => ({
        domain: domain.domain,
        complianceRatio: domain.currentRatio,
        controlCount: domain.controlCount,
      })),
    }));
  const domainComplianceRows = domainComplianceFrameworks.flatMap((framework) =>
    framework.domains.map((domain) => ({
      frameworkId: framework.frameworkId,
      frameworkName: framework.frameworkName,
      domain: domain.domain,
      complianceRatio: domain.complianceRatio,
    })),
  );
  const responsibilityCompleted = responsibilityCompliance
    ? responsibilityCompliance.completed +
      responsibilityCompliance.notApplicable
    : 0;
  const showOpenFindingsCard =
    canViewAssessments && openFindingsPreview !== null;
  const kpiCount =
    2 + (showOpenFindingsCard ? 1 : 0) + (canViewAssessments ? 1 : 0);

  const formatDate = (date: Date | number) =>
    dateFormatter.dateTime(date, {
      day: "2-digit",
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    });
  const formatPercent = (score: number) =>
    dateFormatter.number(score, {
      style: "percent",
      maximumFractionDigits: 0,
    });

  return (
    <div className="flex w-full flex-col gap-6">
      {searchParameters.created ? (
        <FlashToast
          message={translations("created")}
          clearQueryParams={["created"]}
        />
      ) : null}
      <Breadcrumbs
        segments={
          searchParameters.back?.startsWith("/risk-register")
            ? [
                {
                  label: translations("breadcrumbs.riskRegister"),
                  href: searchParameters.back,
                },
                { label: vendor.name },
              ]
            : [
                {
                  label: translations("breadcrumbs.vendors"),
                  href: resolveBackHref(
                    searchParameters.back,
                    "/vendors",
                    "/vendors",
                  ),
                },
                { label: vendor.name },
              ]
        }
      />

      <PageHeader
        icon={Building2}
        title={
          <span className="flex flex-wrap items-center gap-2">
            <span dir="auto">{vendor.name}</span>
            {vendor.tier ? (
              <VendorTierBadge
                tier={vendor.tier}
                label={commonTranslations(`tiers.${vendor.tier}`)}
              />
            ) : null}
          </span>
        }
        description={
          <span className="flex flex-wrap items-center gap-2">
            {vendor.serviceDescription ? (
              <>
                <span dir="auto">{vendor.serviceDescription}</span>
                <span aria-hidden="true">·</span>
              </>
            ) : null}
            {vendor.contactName ? (
              <>
                <span dir="auto">{vendor.contactName}</span>
                <span aria-hidden="true">·</span>
              </>
            ) : null}
            <span>{vendor.contactEmail}</span>
            {vendor.owner ? (
              <>
                <span aria-hidden="true">·</span>
                <span>{vendor.owner.name}</span>
              </>
            ) : null}
          </span>
        }
        meta={
          vendor.tags?.length > 0 ? (
            <div className="flex flex-wrap gap-1">
              {vendor.tags.map((tag) => (
                <Badge
                  key={tag}
                  variant="secondary"
                  className="text-xs"
                  dir="auto"
                >
                  {tag}
                </Badge>
              ))}
            </div>
          ) : null
        }
        actions={
          <ActionGroup>
            {canViewAssessments ? (
              <Button asChild variant="outline" size="sm">
                <Link href={`/vendors/${vendor.id}/compare`}>
                  <Columns2 aria-hidden="true" className="size-4" />
                  {vendorTranslations("compare")}
                </Link>
              </Button>
            ) : null}
            {canCreateAssessment ? (
              <Button asChild size="sm">
                <Link href={`/vendors/${vendor.id}/assessments/new`}>
                  <Plus aria-hidden="true" className="size-4" />
                  {translations("assessments.new")}
                </Link>
              </Button>
            ) : null}
            {canEditVendor ? (
              <Button asChild variant="outline" size="sm">
                <Link href={`/vendors/${vendor.id}/edit`}>
                  <Pencil aria-hidden="true" className="size-4" />
                  {translations("edit")}
                </Link>
              </Button>
            ) : null}
            <Button asChild variant="outline" size="sm">
              <a href={`/api/v1/vendors/${vendor.id}/export`} download>
                <Download aria-hidden="true" className="size-4" />
                {translations("exportCsv")}
              </a>
            </Button>
            <Button asChild variant="outline" size="sm">
              <a href={`/api/vendors/${vendor.id}/report`} download>
                <FileDown aria-hidden="true" className="size-4" />
                {reportTranslations("downloadVendorProfile")}
              </a>
            </Button>
            {canDeleteVendor ? (
              <VendorActionsMenu
                vendorId={vendor.id}
                vendorName={vendor.name}
                assessmentCount={deleteAssessmentCount}
              />
            ) : null}
          </ActionGroup>
        }
      />

      <UrlTabs
        defaultTab={safeTab}
        allowedTabs={allowedTabs}
        scrollable
        className="max-w-full"
      >
        <TabsList>
          <TabsTrigger value="overview">
            {translations("tabs.overview")}
          </TabsTrigger>
          <TabsTrigger value="compliance">
            {translations("tabs.compliance")}
          </TabsTrigger>
          <TabsTrigger value="responsibilities">
            {translations("tabs.responsibilities")}
            {responsibilityCompliance && responsibilityCompliance.total > 0 ? (
              <Badge variant="secondary" className="ms-1 text-xs">
                {responsibilityCompleted}/{responsibilityCompliance.total}
              </Badge>
            ) : null}
          </TabsTrigger>
          {canViewAssessments ? (
            <TabsTrigger value="findings">
              {translations("tabs.findings")}
              {openFindingsCount > 0 ? (
                <Badge variant="secondary" className="ms-1 text-xs">
                  {openFindingsCount}
                </Badge>
              ) : null}
            </TabsTrigger>
          ) : null}
          {canViewAssessments ? (
            <TabsTrigger value="assessments">
              {translations("tabs.assessments")}
            </TabsTrigger>
          ) : null}
        </TabsList>

        <TabsContent value="overview" className="mt-4 flex flex-col gap-6">
          {canViewAssessments ? (
            <div
              className={cn(
                "grid gap-4 sm:grid-cols-2",
                KPI_GRID_CLASSES[kpiCount],
              )}
            >
              <VendorKpiCard
                leading={
                  <ScoreRing
                    score={vendor.overallScore}
                    thresholds={ragThresholds}
                    ariaLabel={`${translations("kpi.overallScore")}: ${
                      vendor.overallScore !== null
                        ? formatPercent(vendor.overallScore)
                        : translations("riskProfile.noScore")
                    }`}
                  />
                }
                label={translations("kpi.overallScore")}
                note={
                  vendor.overallScore !== null
                    ? bandTranslations(overallBand)
                    : undefined
                }
              />
              {showOpenFindingsCard && openFindingsPreview ? (
                <VendorKpiCard
                  icon={<AlertTriangle aria-hidden="true" className="size-4" />}
                  tone="warning"
                  label={statsTranslations("openFindings")}
                  value={String(openFindingsPreview.openCount)}
                  note={
                    openFindingsPreview.openBySeverity.CRITICAL +
                      openFindingsPreview.openBySeverity.HIGH >
                    0
                      ? statsTranslations("openFindingsNote", {
                          critical: openFindingsPreview.openBySeverity.CRITICAL,
                          high: openFindingsPreview.openBySeverity.HIGH,
                        })
                      : undefined
                  }
                />
              ) : null}
              <VendorKpiCard
                icon={<ClipboardCheck aria-hidden="true" className="size-4" />}
                tone="info"
                label={translations("tabs.assessments")}
                value={String(vendor.assessments.length)}
                note={
                  inProgressAssessments > 0
                    ? translations("kpi.inProgress", {
                        count: inProgressAssessments,
                      })
                    : undefined
                }
              />
              <VendorKpiCard
                icon={<CalendarClock aria-hidden="true" className="size-4" />}
                tone="success"
                label={vendorTranslations("sorts.last-assessed")}
                value={
                  vendor.lastAssessedAt
                    ? formatDate(vendor.lastAssessedAt)
                    : "—"
                }
                note={
                  nextReviewDate
                    ? translations("kpi.nextReview", {
                        date: formatDate(nextReviewDate),
                      })
                    : !vendor.lastAssessedAt
                      ? vendorTranslations("notAssessed")
                      : undefined
                }
              />
            </div>
          ) : null}

          <SectionCard
            title={translations("riskProfile.title")}
            description={translations("riskProfile.subtitle")}
            actions={
              canViewAssessments && profile && profile.history.length > 1 ? (
                <Link
                  href={`/vendors/${vendor.id}/compare?left=${profile.history[1]?.id}&right=${profile.history[0]?.id}`}
                  className="text-primary-text text-xs font-medium hover:underline"
                >
                  {translations("riskProfile.compareLastTwo")}
                </Link>
              ) : null
            }
          >
            <div
              className={cn(
                "grid gap-6 lg:items-stretch",
                canViewAssessments
                  ? "lg:grid-cols-[repeat(3,minmax(0,0.55fr))_minmax(320px,1.4fr)]"
                  : "lg:grid-cols-1",
              )}
            >
              <div className="flex flex-col justify-center gap-1.5">
                <span className="text-muted-foreground text-xs">
                  {translations("riskProfile.inherent")}
                </span>
                <span className="flex items-center gap-2">
                  <VendorTierBadge
                    tier={inherentLevel}
                    label={commonTranslations(`tiers.${inherentLevel}`)}
                  />
                </span>
                <span className="text-muted-foreground text-xs">
                  {`${vendorTranslations("tier")}: ${
                    vendor.tier
                      ? commonTranslations(`tiers.${vendor.tier}`)
                      : translations("overview.unspecified")
                  } · ${formTranslations("dataSensitivity")}: ${
                    vendor.dataSensitivity
                      ? formTranslations(
                          `dataSensitivities.${vendor.dataSensitivity}`,
                        )
                      : translations("overview.unspecified")
                  }`}
                </span>
              </div>

              {canViewAssessments ? (
                <div className="flex flex-col justify-center gap-1.5">
                  <span className="text-muted-foreground text-xs">
                    {translations("riskProfile.residual")}
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    {profile?.overallScore !== null &&
                    profile?.overallScore !== undefined ? (
                      <>
                        <ScoreBadge
                          score={profile.overallScore}
                          size="lg"
                          thresholds={ragThresholds}
                        />
                        <Badge
                          variant="secondary"
                          className={ragTintClass(
                            profile.overallScore,
                            ragThresholds,
                          )}
                        >
                          {bandTranslations(
                            ragBand(profile.overallScore, ragThresholds),
                          )}
                        </Badge>
                      </>
                    ) : (
                      <span className="text-muted-foreground text-sm">
                        {translations("riskProfile.noScore")}
                      </span>
                    )}
                  </div>
                  <span className="text-muted-foreground text-xs">
                    {vendor.lastAssessedAt
                      ? vendorTranslations("assessed", {
                          date: formatDate(vendor.lastAssessedAt),
                        })
                      : translations("riskProfile.noScore")}
                  </span>
                </div>
              ) : null}

              {canViewAssessments ? (
                <>
                  <div className="flex flex-col justify-center gap-1.5">
                    <span className="text-muted-foreground text-xs">
                      {translations("riskProfile.trend")}
                    </span>
                    <div className="flex flex-wrap items-center gap-2">
                      {profile ? (
                        <Badge
                          variant="secondary"
                          className={cn(
                            profile.trend === "up"
                              ? "bg-success/10 text-success-text"
                              : profile.trend === "down"
                                ? "bg-destructive/10 text-destructive-text"
                                : "bg-muted text-muted-foreground",
                          )}
                        >
                          {profile.trend === "up"
                            ? translations("riskProfile.trendingUp")
                            : profile.trend === "down"
                              ? translations("riskProfile.trendingDown")
                              : translations("riskProfile.stable")}
                        </Badge>
                      ) : (
                        <span className="text-muted-foreground text-sm">
                          {translations("riskProfile.noScore")}
                        </span>
                      )}
                    </div>
                    <span className="text-muted-foreground text-xs">
                      {translations("riskProfile.trendNote")}
                    </span>
                  </div>

                  <div className="bg-muted/30 border-border/60 rounded-lg border px-4 py-3">
                    {trendSeries.length > 0 ? (
                      <VendorRiskTrendChart
                        thresholds={ragThresholds}
                        points={trendSeries.map((point) => ({
                          id: point.id,
                          score: point.score,
                          scoreLabel: formatPercent(point.score),
                          dateLabel: dateFormatter.dateTime(point.date, {
                            month: "short",
                            year: "2-digit",
                            timeZone: "UTC",
                          }),
                        }))}
                        ariaLabel={translations("riskProfile.trendAria", {
                          count: trendSeries.length,
                        })}
                      />
                    ) : (
                      <p className="text-muted-foreground py-6 text-center text-xs">
                        {translations("riskProfile.noScore")}
                      </p>
                    )}
                  </div>
                </>
              ) : null}
            </div>
          </SectionCard>

          <div className="grid gap-6 lg:grid-cols-[minmax(0,1.9fr)_minmax(320px,1fr)] lg:items-start">
            <div className="flex min-w-0 flex-col gap-6">
              {canViewAssessments ? (
                <SectionCard
                  title={translations("compliance.domainCompliance")}
                  description={translations("overview.scoreBreakdownSubtitle")}
                  actions={
                    <Link
                      href={tabHref("compliance")}
                      className="text-primary-text text-xs font-medium hover:underline"
                    >
                      {translations("overview.viewCompliance")}
                    </Link>
                  }
                >
                  {domainComplianceRows.length > 0 ? (
                    <div className="flex flex-col gap-5">
                      {domainComplianceRows
                        .slice(0, MAX_OVERVIEW_DOMAINS)
                        .map((item) => {
                          const percent = Math.round(
                            item.complianceRatio * 100,
                          );
                          return (
                            <div
                              key={`${item.frameworkId}-${item.domain}`}
                              className="flex flex-col gap-1.5"
                            >
                              <div className="flex items-center justify-between gap-3 text-sm">
                                <span
                                  title={`${item.frameworkName} · ${item.domain}`}
                                >
                                  {item.domain}
                                </span>
                                <span className="text-muted-foreground tabular-nums">
                                  {dateFormatter.number(item.complianceRatio, {
                                    style: "percent",
                                    maximumFractionDigits: 0,
                                  })}
                                </span>
                              </div>
                              <ProgressBar
                                value={percent}
                                label={`${item.frameworkName} ${item.domain}`}
                                className={ragProgressClass(
                                  item.complianceRatio,
                                  ragThresholds,
                                )}
                              />
                            </div>
                          );
                        })}
                    </div>
                  ) : (
                    <EmptyState
                      compact
                      icon="assessments"
                      title={translations("compliance.noDataTitle")}
                      description={translations("compliance.noDataDescription")}
                    />
                  )}
                </SectionCard>
              ) : null}

              {canViewAssessments ? (
                <SectionCard
                  title={translations("overview.assessmentHistoryTitle")}
                  description={translations(
                    "overview.assessmentHistorySubtitle",
                  )}
                  actions={
                    <Link
                      href={tabHref("assessments")}
                      className="text-primary-text text-xs font-medium hover:underline"
                    >
                      {translations("overview.viewAll")}
                    </Link>
                  }
                >
                  {sortedAssessments.length === 0 ? (
                    <EmptyState
                      compact
                      icon="assessments"
                      title={translations("assessments.emptyTitle")}
                      description={translations("assessments.emptyDescription")}
                    />
                  ) : (
                    <Table>
                      <caption className="sr-only">
                        {translations("overview.assessmentHistoryTitle")}
                      </caption>
                      <TableHeader>
                        <TableRow>
                          <TableHead>
                            {translations("overview.assessmentColumn")}
                          </TableHead>
                          <TableHead>
                            {translations("overview.statusColumn")}
                          </TableHead>
                          <TableHead>
                            {translations("overview.scoreColumn")}
                          </TableHead>
                          <TableHead>
                            {translations("overview.completedColumn")}
                          </TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {sortedAssessments
                          .slice(0, MAX_OVERVIEW_ASSESSMENTS)
                          .map((assessment) => {
                            const completedDate =
                              assessment.completedAt ??
                              assessment.submittedAt ??
                              assessment.createdAt;
                            const dateLabel =
                              assessment.status === "COMPLETED"
                                ? formatDate(completedDate)
                                : assessment.dueDate
                                  ? translations("overview.due", {
                                      date: formatDate(assessment.dueDate),
                                    })
                                  : "—";
                            return (
                              <TableRow key={assessment.id}>
                                <TableCell className="whitespace-normal">
                                  <Link
                                    href={`/assessments/${assessment.id}`}
                                    className="font-medium hover:underline"
                                  >
                                    {assessment.title}
                                  </Link>
                                  <span className="text-muted-foreground block text-xs">
                                    {assessment.template
                                      ? `${assessment.template.name} v${assessment.template.version}`
                                      : translations("assessments.noTemplate")}
                                  </span>
                                </TableCell>
                                <TableCell>
                                  <AssessmentStatusBadge
                                    status={assessment.status}
                                  />
                                </TableCell>
                                <TableCell>
                                  {assessment.score !== null ? (
                                    <ScoreBadge
                                      score={assessment.score}
                                      size="sm"
                                      thresholds={ragThresholds}
                                    />
                                  ) : (
                                    <span className="text-muted-foreground">
                                      —
                                    </span>
                                  )}
                                </TableCell>
                                <TableCell className="text-muted-foreground text-xs">
                                  {dateLabel}
                                </TableCell>
                              </TableRow>
                            );
                          })}
                      </TableBody>
                    </Table>
                  )}
                </SectionCard>
              ) : null}

              {showOpenFindingsCard && openFindingsPreview ? (
                <SectionCard
                  title={statsTranslations("openFindings")}
                  description={translations("overview.openFindingsSubtitle")}
                  actions={
                    <Link
                      href={tabHref("findings")}
                      className="text-primary-text text-xs font-medium hover:underline"
                    >
                      {translations("overview.viewAll")}
                    </Link>
                  }
                >
                  {openFindingsPreview.findings.length === 0 ? (
                    <EmptyState
                      compact
                      icon="findings"
                      title={translations("findings.emptyTitle")}
                      description={translations("findings.emptyDescription")}
                    />
                  ) : (
                    <div className="flex flex-col gap-2">
                      {openFindingsPreview.findings.map((finding) => {
                        const metaParts = [
                          finding.assessmentTitle,
                          finding.controlCodes.length > 0
                            ? finding.controlCodes.join(", ")
                            : null,
                        ].filter((part): part is string => Boolean(part));
                        return (
                          <Link
                            key={finding.id}
                            href={`/assessments/${finding.assessmentId}`}
                            className="hover:bg-accent/40 flex items-start justify-between gap-3 rounded-md border p-3"
                          >
                            <div className="flex min-w-0 items-start gap-2.5">
                              <span
                                className={cn(
                                  "mt-1 flex size-7 shrink-0 items-center justify-center rounded-md",
                                  SEVERITY_ICON_STYLES[finding.severity] ??
                                    "bg-muted text-muted-foreground",
                                )}
                              >
                                <AlertTriangle
                                  aria-hidden="true"
                                  className="size-3.5"
                                />
                              </span>
                              <div className="min-w-0">
                                <span className="block truncate text-sm font-medium">
                                  {finding.title}
                                </span>
                                <span className="text-muted-foreground block truncate text-xs">
                                  {metaParts.join(" · ")}
                                </span>
                              </div>
                            </div>
                            <div className="flex shrink-0 flex-col items-end gap-1">
                              <Badge
                                className={
                                  SEVERITY_STYLES[finding.severity] ?? ""
                                }
                              >
                                {commonTranslations.has(
                                  `tiers.${finding.severity}`,
                                )
                                  ? commonTranslations(
                                      `tiers.${finding.severity}`,
                                    )
                                  : finding.severity}
                              </Badge>
                              <span className="text-muted-foreground text-xs">
                                {translations("overview.opened", {
                                  date: formatDate(finding.createdAt),
                                })}
                              </span>
                            </div>
                          </Link>
                        );
                      })}
                    </div>
                  )}
                </SectionCard>
              ) : null}

              <SectionCard title={translations("certifications")}>
                <CertificationsManager
                  vendorId={vendor.id}
                  certifications={certificationViews}
                  attachments={certificationAttachmentMap}
                  canEdit={canEditVendor}
                  frameworkOptions={frameworkOptions}
                />
              </SectionCard>
            </div>

            <div className="flex min-w-0 flex-col gap-6">
              <SectionCard
                title={translations("overview.vendorProfileTitle")}
                description={translations("overview.vendorProfileSubtitle")}
              >
                <dl className="m-0 flex flex-col">
                  {vendor.contactName ? (
                    <ProfileField label={formTranslations("contactName")}>
                      <span dir="auto">{vendor.contactName}</span>
                    </ProfileField>
                  ) : null}
                  <ProfileField label={formTranslations("contactEmail")}>
                    <span dir="auto">{vendor.contactEmail}</span>
                  </ProfileField>
                  {vendor.serviceDescription ? (
                    <ProfileField
                      label={translations("overview.serviceProvided")}
                    >
                      <span dir="auto">{vendor.serviceDescription}</span>
                    </ProfileField>
                  ) : null}
                  <ProfileField label={translations("overview.riskOwner")}>
                    {vendor.owner?.name ?? translations("overview.unassigned")}
                  </ProfileField>
                  {vendor.externalId ? (
                    <ProfileField label={translations("overview.externalId")}>
                      <span className="font-mono text-xs">
                        {vendor.externalId}
                      </span>
                    </ProfileField>
                  ) : null}
                  <ProfileField
                    label={translations("overview.dataSensitivity")}
                  >
                    {vendor.dataSensitivity
                      ? formTranslations(
                          `dataSensitivities.${vendor.dataSensitivity}`,
                        )
                      : translations("overview.unspecified")}
                  </ProfileField>
                  {vendor.contractValue ? (
                    <ProfileField label={formTranslations("contractValue")}>
                      {formTranslations(`levels.${vendor.contractValue}`)}
                    </ProfileField>
                  ) : null}
                  {vendor.contractRenewalDate ? (
                    <ProfileField
                      label={translations("overview.contractRenewal")}
                    >
                      <span
                        className={
                          contractRenewalOverdue
                            ? "text-destructive font-medium"
                            : undefined
                        }
                      >
                        {formatDate(vendor.contractRenewalDate)}
                        {contractRenewalOverdue ? (
                          <span className="ms-1.5">
                            {" · "}
                            {translations("overview.overdue")}
                          </span>
                        ) : null}
                      </span>
                    </ProfileField>
                  ) : null}
                  {vendor.website ? (
                    <ProfileField label={translations("overview.website")}>
                      {isValidVendorWebsiteUrl(vendor.website) ? (
                        <a
                          href={vendor.website}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-primary-text hover:underline"
                        >
                          {vendor.website}
                        </a>
                      ) : (
                        <span dir="auto">{vendor.website}</span>
                      )}
                    </ProfileField>
                  ) : null}
                  {vendorAttachments.length > 0 ? (
                    <ProfileField label={translations("overview.attachments")}>
                      <span className="flex flex-col items-end gap-1">
                        {vendorAttachments.map((attachment) => (
                          <a
                            key={attachment.id}
                            href={`/api/attachments/${attachment.id}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-primary-text max-w-48 truncate text-xs hover:underline"
                          >
                            <span dir="auto">
                              {attachment.displayName ?? attachment.fileName}
                            </span>
                          </a>
                        ))}
                      </span>
                    </ProfileField>
                  ) : null}
                </dl>
                {vendor.tags.length > 0 ? (
                  <div className="border-border/60 mt-3 flex flex-wrap gap-1 border-t pt-3">
                    {vendor.tags.map((tag) => (
                      <Badge
                        key={tag}
                        variant="secondary"
                        className="text-xs"
                        dir="auto"
                      >
                        {tag}
                      </Badge>
                    ))}
                  </div>
                ) : null}
              </SectionCard>

              {canViewAssessments ? (
                <SectionCard
                  title={translations("overview.frameworkCoverageTitle")}
                  description={translations(
                    "overview.frameworkCoverageSubtitle",
                  )}
                >
                  {frameworkSummaries.length === 0 ? (
                    <EmptyState
                      compact
                      icon="frameworks"
                      title={translations("compliance.noFrameworksTitle")}
                      description={translations(
                        "compliance.noFrameworksDescription",
                      )}
                    />
                  ) : (
                    <div className="flex flex-col gap-4">
                      {frameworkSummaries.map((framework) => (
                        <Link
                          key={framework.frameworkId}
                          href={`/vendors/${vendor.id}/frameworks/${framework.frameworkId}?tab=${safeTab}${backQuery}`}
                          className="group flex flex-col gap-1.5"
                        >
                          <div className="flex items-center justify-between gap-3 text-sm">
                            <span className="font-medium group-hover:underline">
                              {framework.frameworkName}
                            </span>
                            <span
                              className={cn(
                                "text-xs font-semibold tabular-nums",
                                framework.ratio === null
                                  ? "text-muted-foreground"
                                  : undefined,
                              )}
                            >
                              {framework.ratio !== null
                                ? dateFormatter.number(framework.ratio, {
                                    style: "percent",
                                    maximumFractionDigits: 0,
                                  })
                                : translations("compliance.noAssessmentData")}
                            </span>
                          </div>
                          {framework.ratio !== null ? (
                            <ProgressBar
                              value={Math.round(framework.ratio * 100)}
                              label={framework.frameworkName}
                              className={ragProgressClass(
                                framework.ratio,
                                ragThresholds,
                              )}
                            />
                          ) : (
                            <div className="bg-border h-1.5 rounded-full" />
                          )}
                        </Link>
                      ))}
                    </div>
                  )}
                </SectionCard>
              ) : null}

              {canViewAssessments ? (
                <SectionCard
                  title={translations("assessments.activity")}
                  description={translations("overview.activitySubtitle")}
                  actions={
                    <Link
                      href={tabHref("assessments")}
                      className="text-primary-text text-xs font-medium hover:underline"
                    >
                      {translations("overview.viewTimeline")}
                    </Link>
                  }
                >
                  <VendorTimeline events={timelinePreview} />
                </SectionCard>
              ) : null}
            </div>
          </div>
        </TabsContent>
        <TabsContent value="compliance" className="mt-4 flex flex-col gap-6">
          <div
            className={cn(
              "grid gap-4",
              canViewAssessments
                ? "sm:grid-cols-2 xl:grid-cols-3"
                : "sm:grid-cols-2",
            )}
          >
            {canViewAssessments ? (
              <ScoreStatCard
                label={translations("compliance.vendorCompliance")}
                score={vendor.overallScore}
                thresholds={ragThresholds}
                icon={<Target aria-hidden="true" className="size-4" />}
                tone="accent"
                note={
                  vendor.overallScore !== null
                    ? bandTranslations(overallBand)
                    : undefined
                }
              />
            ) : null}
            <ScoreStatCard
              label={translations("compliance.yourCompliance")}
              score={
                responsibilityCompliance
                  ? responsibilityCompliance.total > 0
                    ? responsibilityCompliance.percent / 100
                    : null
                  : null
              }
              thresholds={ragThresholds}
              icon={<ShieldCheck aria-hidden="true" className="size-4" />}
              tone="info"
              note={
                responsibilityCompliance
                  ? translations("compliance.yourComplianceNote", {
                      completed: responsibilityCompleted,
                      total: responsibilityCompliance.total,
                    })
                  : translations("compliance.noResponsibilities")
              }
            />
            {canViewAssessments ? (
              <VendorKpiCard
                icon={<ClipboardCheck aria-hidden="true" className="size-4" />}
                tone="success"
                label={translations("compliance.latestAssessment")}
                value={
                  sortedAssessments[0]
                    ? formatDate(assessmentTimestamp(sortedAssessments[0]))
                    : "—"
                }
                note={sortedAssessments[0]?.title}
              />
            ) : null}
          </div>

          <InfoCallout title={translations("compliance.howNumbersDifferTitle")}>
            {translations("compliance.howNumbersDifferBody")}
          </InfoCallout>

          <div
            className={cn(
              "grid gap-6 lg:items-start",
              canViewAssessments
                ? "lg:grid-cols-[minmax(0,1.6fr)_minmax(300px,0.9fr)]"
                : "lg:max-w-xl",
            )}
          >
            {canViewAssessments ? (
              <SectionCard
                title={translations("compliance.domainCompliance")}
                description={translations(
                  "compliance.domainComplianceSubtitle",
                )}
                actions={
                  domainComplianceFrameworks.length > 0 ? (
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs">
                      <span className="text-muted-foreground flex items-center gap-1.5">
                        <span
                          aria-hidden="true"
                          className="size-2.5 rounded-full bg-[var(--rag-green)]"
                        />
                        {translations("compliance.ragGreen", {
                          percent: Math.round(ragThresholds.green * 100),
                        })}
                      </span>
                      <span className="text-muted-foreground flex items-center gap-1.5">
                        <span
                          aria-hidden="true"
                          className="size-2.5 rounded-full bg-[var(--rag-amber)]"
                        />
                        {translations("compliance.ragAmber", {
                          percent: Math.round(ragThresholds.amber * 100),
                        })}
                      </span>
                      <span className="text-muted-foreground flex items-center gap-1.5">
                        <span
                          aria-hidden="true"
                          className="size-2.5 rounded-full bg-[var(--rag-red)]"
                        />
                        {translations("compliance.ragRed", {
                          percent: Math.round(ragThresholds.amber * 100),
                        })}
                      </span>
                    </div>
                  ) : undefined
                }
              >
                {domainComplianceFrameworks.length > 0 ? (
                  <div className="flex flex-col gap-5">
                    {domainComplianceFrameworks.map(
                      (framework, frameworkIndex) => (
                        <div
                          key={framework.frameworkId}
                          className={cn(
                            "flex flex-col gap-2",
                            frameworkIndex > 0 &&
                              "border-border/60 border-t pt-5",
                          )}
                        >
                          <div className="flex flex-wrap items-baseline justify-between gap-2">
                            <h3 className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
                              {framework.frameworkName}
                              {framework.frameworkVersion
                                ? ` ${framework.frameworkVersion}`
                                : ""}
                            </h3>
                            <span className="text-muted-foreground shrink-0 text-xs tabular-nums">
                              {translations("compliance.controlsCount", {
                                count: framework.totalControlCount,
                              })}
                            </span>
                          </div>
                          {framework.domains.map((item) => {
                            const ratioPercent = Math.round(
                              item.complianceRatio * 100,
                            );
                            const percentLabel = dateFormatter.number(
                              item.complianceRatio,
                              {
                                style: "percent",
                                maximumFractionDigits: 0,
                              },
                            );
                            return (
                              <div
                                key={item.domain}
                                className="flex flex-col gap-1"
                              >
                                <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
                                  <span className="min-w-0 font-medium break-words">
                                    {item.domain}
                                  </span>
                                  <span className="text-muted-foreground shrink-0 text-xs tabular-nums">
                                    {percentLabel} ·{" "}
                                    {translations("compliance.controlsCount", {
                                      count: item.controlCount,
                                    })}
                                  </span>
                                </div>
                                <ProgressBar
                                  value={ratioPercent}
                                  label={`${framework.frameworkName} ${item.domain}`}
                                  className={ragProgressClass(
                                    item.complianceRatio,
                                    ragThresholds,
                                  )}
                                />
                              </div>
                            );
                          })}
                        </div>
                      ),
                    )}
                  </div>
                ) : (
                  <EmptyState
                    compact
                    icon="assessments"
                    title={translations("compliance.noDataTitle")}
                    description={translations("compliance.noDataDescription")}
                  />
                )}
              </SectionCard>
            ) : null}

            <div className="flex flex-col gap-6">
              {canViewAssessments ? (
                <SectionCard
                  title={translations("compliance.frameworkCompliance")}
                  description={translations(
                    "compliance.frameworkComplianceSubtitle",
                  )}
                >
                  {frameworkSummaries.length === 0 ? (
                    <EmptyState
                      compact
                      icon="frameworks"
                      title={translations("compliance.noFrameworksTitle")}
                      description={translations(
                        "compliance.noFrameworksDescription",
                      )}
                    />
                  ) : (
                    <div className="flex flex-col gap-3">
                      {frameworkSummaries.map((framework) => {
                        const band = ragBand(framework.ratio, ragThresholds);
                        const badgeClass =
                          band === "green"
                            ? "bg-[var(--rag-green)]/10 text-[var(--rag-green-text)]"
                            : band === "amber"
                              ? "bg-[var(--rag-amber)]/10 text-[var(--rag-amber-text)]"
                              : band === "red"
                                ? "bg-[var(--rag-red)]/10 text-[var(--rag-red-text)]"
                                : "bg-muted text-muted-foreground";
                        return (
                          <Link
                            key={framework.frameworkId}
                            href={`/vendors/${vendor.id}/frameworks/${framework.frameworkId}?tab=${safeTab}${backQuery}`}
                            className="hover:bg-accent/40 flex flex-col gap-2 rounded-lg border p-4 transition-colors"
                          >
                            <div className="flex items-start justify-between gap-3">
                              <span className="min-w-0">
                                <span className="block truncate text-sm font-medium">
                                  {framework.frameworkName}
                                </span>
                                {framework.frameworkVersion ? (
                                  <span className="text-muted-foreground block text-xs">
                                    {framework.frameworkVersion}
                                  </span>
                                ) : null}
                              </span>
                              {framework.ratio !== null ? (
                                <Badge
                                  variant="secondary"
                                  className={cn("tabular-nums", badgeClass)}
                                >
                                  {formatPercent(framework.ratio)}
                                </Badge>
                              ) : (
                                <Badge variant="secondary">
                                  {translations("compliance.noAssessmentData")}
                                </Badge>
                              )}
                            </div>
                            {framework.ratio !== null ? (
                              <>
                                {framework.assessment ? (
                                  <span className="text-muted-foreground text-xs">
                                    {framework.assessment.title} ·{" "}
                                    {formatDate(framework.assessment.date)}
                                  </span>
                                ) : null}
                                <ProgressBar
                                  value={Math.round(framework.ratio * 100)}
                                  label={framework.frameworkName}
                                  className={ragProgressClass(
                                    framework.ratio,
                                    ragThresholds,
                                  )}
                                />
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-muted-foreground text-xs">
                                    {translations(
                                      "compliance.frameworkCardMeta",
                                      {
                                        assessed:
                                          framework.assessedControlCount,
                                        total: framework.totalControlCount,
                                        gaps: framework.gapCount,
                                      },
                                    )}
                                  </span>
                                  <ChevronRight
                                    aria-hidden="true"
                                    className="text-muted-foreground size-4 shrink-0 rtl:rotate-180"
                                  />
                                </div>
                              </>
                            ) : (
                              <span className="text-muted-foreground text-xs">
                                {translations("compliance.frameworkNoData")}
                              </span>
                            )}
                          </Link>
                        );
                      })}
                    </div>
                  )}
                </SectionCard>
              ) : null}

              <SectionCard
                title={translations("compliance.yourResponsibilitiesTitle")}
                description={translations(
                  "compliance.yourResponsibilitiesSubtitle",
                )}
              >
                {responsibilityCompliance ? (
                  <div className="flex flex-col gap-4">
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="font-subtext text-2xl leading-none font-bold tabular-nums">
                        {responsibilityCompliance.percent}%
                      </span>
                    </div>
                    <ProgressBar
                      value={responsibilityCompliance.percent}
                      label={customerResponsibilityTranslations("progress", {
                        completed: responsibilityCompleted,
                        total: responsibilityCompliance.total,
                        percent: responsibilityCompliance.percent,
                      })}
                      tone={
                        responsibilityCompliance.percent >= 100
                          ? "success"
                          : "accent"
                      }
                    />
                    <span className="text-muted-foreground text-xs">
                      {customerResponsibilityTranslations("progress", {
                        completed: responsibilityCompleted,
                        total: responsibilityCompliance.total,
                        percent: responsibilityCompliance.percent,
                      })}
                    </span>
                    <div>
                      <Button asChild variant="outline" size="sm">
                        <Link href={tabHref("responsibilities")}>
                          {translations("compliance.manageResponsibilities")}
                        </Link>
                      </Button>
                    </div>
                  </div>
                ) : (
                  <p className="text-muted-foreground text-sm">
                    {translations("compliance.noResponsibilities")}
                  </p>
                )}
              </SectionCard>
            </div>
          </div>
        </TabsContent>

        <TabsContent value="responsibilities" className="mt-4">
          {responsibilityCompliance ? (
            <div className="grid gap-6 lg:grid-cols-[minmax(0,1.9fr)_minmax(280px,0.85fr)] lg:items-start">
              <div className="flex min-w-0 flex-col gap-6">
                <CustomerResponsibilityManager
                  vendorId={vendor.id}
                  canEdit={canEditVendor}
                />
              </div>
              <div className="flex min-w-0 flex-col gap-6">
                <SectionCard
                  title={customerResponsibilityTranslations("overviewTitle")}
                  description={customerResponsibilityTranslations(
                    "overviewSubtitle",
                  )}
                >
                  <div className="flex flex-col gap-4">
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="font-subtext text-2xl leading-none font-bold tabular-nums">
                        {responsibilityCompliance.percent}%
                      </span>
                    </div>
                    <StackedProgressBar
                      label={customerResponsibilityTranslations("progress", {
                        completed: responsibilityCompleted,
                        total: responsibilityCompliance.total,
                        percent: responsibilityCompliance.percent,
                      })}
                      segments={[
                        {
                          key: "completed",
                          value: responsibilityCompliance.completed,
                          className: "bg-success",
                        },
                        {
                          key: "inProgress",
                          value: responsibilityCompliance.inProgress,
                          className: "bg-primary",
                        },
                        {
                          key: "pending",
                          value: responsibilityCompliance.pending,
                          className: "bg-warning",
                        },
                        {
                          key: "notApplicable",
                          value: responsibilityCompliance.notApplicable,
                          className: "bg-muted-foreground/35",
                        },
                      ]}
                    />
                    <div className="flex flex-col gap-2">
                      <div className="flex items-baseline justify-between gap-3 text-sm">
                        <span className="text-muted-foreground">
                          {customerResponsibilityTranslations(
                            "statuses.COMPLETED",
                          )}
                        </span>
                        <span className="font-semibold tabular-nums">
                          {responsibilityCompliance.completed}
                        </span>
                      </div>
                      <div className="flex items-baseline justify-between gap-3 text-sm">
                        <span className="text-muted-foreground">
                          {customerResponsibilityTranslations(
                            "statuses.IN_PROGRESS",
                          )}
                        </span>
                        <span className="font-semibold tabular-nums">
                          {responsibilityCompliance.inProgress}
                        </span>
                      </div>
                      <div className="flex items-baseline justify-between gap-3 text-sm">
                        <span className="text-muted-foreground">
                          {customerResponsibilityTranslations(
                            "statuses.PENDING",
                          )}
                        </span>
                        <span className="font-semibold tabular-nums">
                          {responsibilityCompliance.pending}
                        </span>
                      </div>
                      <div className="flex items-baseline justify-between gap-3 text-sm">
                        <span className="text-muted-foreground">
                          {customerResponsibilityTranslations(
                            "statuses.NOT_APPLICABLE",
                          )}
                        </span>
                        <span className="font-semibold tabular-nums">
                          {responsibilityCompliance.notApplicable}
                        </span>
                      </div>
                    </div>
                    <span className="text-muted-foreground text-xs">
                      {customerResponsibilityTranslations("progress", {
                        completed: responsibilityCompleted,
                        total: responsibilityCompliance.total,
                        percent: responsibilityCompliance.percent,
                      })}
                    </span>
                  </div>
                </SectionCard>
                <SectionCard
                  title={customerResponsibilityTranslations("howItWorksTitle")}
                >
                  <p className="text-muted-foreground text-sm leading-relaxed">
                    {customerResponsibilityTranslations("howItWorksBody")}
                  </p>
                </SectionCard>
              </div>
            </div>
          ) : (
            <div className="grid gap-6 lg:grid-cols-[minmax(0,1.9fr)_minmax(280px,0.85fr)] lg:items-start">
              <SectionCard title={customerResponsibilityTranslations("title")}>
                <EmptyState
                  compact
                  icon="frameworks"
                  title={customerResponsibilityTranslations("emptyTitle")}
                  description={customerResponsibilityTranslations(
                    "emptyDescription",
                  )}
                />
              </SectionCard>
              <SectionCard
                title={customerResponsibilityTranslations("howItWorksTitle")}
              >
                <p className="text-muted-foreground text-sm leading-relaxed">
                  {customerResponsibilityTranslations("howItWorksBody")}
                </p>
              </SectionCard>
            </div>
          )}
        </TabsContent>

        {canViewAssessments ? (
          <TabsContent value="findings" className="mt-4 flex flex-col gap-6">
            <SectionCard
              title={
                <>
                  {translations("findings.title")}
                  {openFindingsCount > 0 ? (
                    <span className="text-muted-foreground ms-2 text-sm font-normal">
                      {translations("findings.openCount", {
                        count: openFindingsCount,
                      })}
                    </span>
                  ) : null}
                </>
              }
            >
              {findings.length > 0 ? (
                <div className="flex flex-col gap-2">
                  {findings.map((finding) => (
                    <Link
                      key={finding.id}
                      href={`/assessments/${finding.assessmentId}`}
                      className="hover:bg-accent/40 flex items-center justify-between gap-3 rounded-md border p-3"
                    >
                      <div className="flex min-w-0 flex-col">
                        <span className="truncate text-sm font-medium">
                          {finding.title}
                        </span>
                        <span className="text-muted-foreground truncate text-xs">
                          {finding.assessmentTitle}
                        </span>
                      </div>
                      <FindingBadges
                        severity={finding.severity}
                        status={finding.status}
                      />
                    </Link>
                  ))}
                  {totalFindings > findings.length ? (
                    <Link
                      href={`/risk-register?vendorId=${vendor.id}`}
                      className="text-muted-foreground text-xs hover:underline"
                    >
                      {translations("findings.viewAll", {
                        count: totalFindings,
                      })}
                    </Link>
                  ) : null}
                </div>
              ) : (
                <EmptyState
                  compact
                  icon="findings"
                  title={translations("findings.emptyTitle")}
                  description={translations("findings.emptyDescription")}
                />
              )}
            </SectionCard>
          </TabsContent>
        ) : null}

        {canViewAssessments ? (
          <TabsContent value="assessments" className="mt-4 flex flex-col gap-6">
            <SectionCard
              title={translations("assessments.title")}
              actions={
                canCreateAssessment ? (
                  <Button asChild size="sm">
                    <Link href={`/vendors/${vendor.id}/assessments/new`}>
                      <Plus aria-hidden="true" className="size-4" />
                      {translations("assessments.new")}
                    </Link>
                  </Button>
                ) : null
              }
            >
              {vendor.assessments.length === 0 ? (
                <EmptyState
                  compact
                  icon="assessments"
                  title={translations("assessments.emptyTitle")}
                  description={translations("assessments.emptyDescription")}
                />
              ) : (
                <div className="flex flex-col gap-2">
                  {vendor.assessments
                    .slice(0, MAX_VENDOR_ASSESSMENTS)
                    .map((assessment) => (
                      <Link
                        key={assessment.id}
                        href={`/assessments/${assessment.id}`}
                        className="hover:bg-accent/40 flex items-center justify-between gap-3 rounded-md border p-3"
                      >
                        <div className="flex flex-col">
                          <span className="text-sm font-medium">
                            {assessment.title}
                          </span>
                          <span className="text-muted-foreground text-xs">
                            {assessment.template
                              ? `${assessment.template.name} v${assessment.template.version}`
                              : translations("assessments.noTemplate")}
                            {assessment.dueDate
                              ? translations("assessments.due", {
                                  date: dateFormatter.dateTime(
                                    assessment.dueDate,
                                    {
                                      day: "2-digit",
                                      month: "short",
                                      year: "numeric",
                                      timeZone: "UTC",
                                    },
                                  ),
                                })
                              : ""}
                          </span>
                        </div>
                        <AssessmentStatusBadge status={assessment.status} />
                      </Link>
                    ))}
                  {vendor.assessments.length > MAX_VENDOR_ASSESSMENTS ? (
                    <Link
                      href={`/assessments?vendorId=${vendor.id}`}
                      className="text-muted-foreground text-xs hover:underline"
                    >
                      {translations("assessments.viewAll", {
                        count: vendor.assessments.length,
                      })}
                    </Link>
                  ) : null}
                </div>
              )}
            </SectionCard>

            <SectionCard title={translations("assessments.activity")}>
              <VendorTimeline events={timeline} />
            </SectionCard>
          </TabsContent>
        ) : null}
      </UrlTabs>
    </div>
  );
}
