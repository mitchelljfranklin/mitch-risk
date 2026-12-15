import type { Metadata } from "next";
import Link from "next/link";
import dynamicImport from "next/dynamic";
import {
  AlertTriangle,
  Building2,
  ClipboardCheck,
  Download,
  Gauge,
  LayoutDashboard,
  Plus,
  ShieldAlert,
} from "lucide-react";
import { getFormatter, getTranslations } from "next-intl/server";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { StatCard, ScoreStatCard } from "@/components/stat-card";
import { AttentionGroups } from "@/components/attention-groups";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { ScoreBadge } from "@/components/score-badge";
import { SectionCard } from "@/components/section-card";
import { VendorTierBadge } from "@/components/vendor-tier-badge";
import { Skeleton } from "@/components/ui/skeleton";
import { requirePermission } from "@/lib/auth";
import { PERMISSIONS, hasPermission } from "@/lib/permissions";
import { getDashboardData } from "@/lib/db/compliance";
import { getFindingSummary } from "@/lib/db/findings";
import { listUpcomingKeyDates } from "@/lib/db/dashboard";
import { getNotificationCounts } from "@/lib/db/notifications";
import { prisma } from "@/lib/prisma";

const DashboardCharts = dynamicImport(
  () =>
    import("@/components/dashboard-charts").then((mod) => ({
      default: mod.DashboardCharts,
    })),
  {
    loading: () => (
      <div className="flex flex-col gap-6">
        <Skeleton className="h-[300px] w-full rounded-lg" />
        <Skeleton className="h-[300px] w-full rounded-lg" />
      </div>
    ),
  },
);

const AssessmentTimeline = dynamicImport(
  () =>
    import("@/components/assessment-timeline").then((mod) => ({
      default: mod.AssessmentTimeline,
    })),
  {
    loading: () => <Skeleton className="h-[200px] w-full rounded-lg" />,
  },
);

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const translations = await getTranslations("Dashboard");
  return { title: translations("metaTitle") };
}

function generateContributionDays(dates: Date[]) {
  const assessmentsByDay = new Map<string, number>();
  for (const date of dates) {
    const dateKey = date.toISOString().slice(0, 10);
    assessmentsByDay.set(dateKey, (assessmentsByDay.get(dateKey) ?? 0) + 1);
  }
  const days: { date: string; count: number }[] = [];
  const today = new Date();
  for (let index = 365; index >= 0; index--) {
    const date = new Date(today);
    date.setDate(date.getDate() - index);
    const dateKey = date.toISOString().slice(0, 10);
    days.push({ date: dateKey, count: assessmentsByDay.get(dateKey) ?? 0 });
  }
  return days;
}

export default async function DashboardPage() {
  const user = await requirePermission(PERMISSIONS.VENDORS_VIEW);
  const translations = await getTranslations("Dashboard");
  const commonTranslations = await getTranslations("Common");
  const dateFormatter = await getFormatter();
  const canCreateVendor = hasPermission(
    user.permissions,
    PERMISSIONS.VENDORS_CREATE,
  );
  const canViewAssessments = hasPermission(
    user.permissions,
    PERMISSIONS.ASSESSMENTS_VIEW,
  );

  const [dashboardData, findingSummary, upcoming, notificationCounts] =
    await Promise.all([
      getDashboardData(),
      getFindingSummary(),
      listUpcomingKeyDates(60),
      getNotificationCounts(),
    ]);

  const oneYearAgo = new Date();
  oneYearAgo.setFullYear(oneYearAgo.getFullYear() - 1);
  const recentAssessments = await prisma.assessment.findMany({
    where: { createdAt: { gte: oneYearAgo }, status: { not: "DRAFT" } },
    select: { createdAt: true },
  });

  const contributionDays = generateContributionDays(
    recentAssessments.map((assessment) => assessment.createdAt),
  );

  const {
    scoreDistribution,
    topDeficientControls,
    vendors: portfolio,
    vendorTrend,
    findingTrend,
    scoreTrend,
    portfolioScoreTrend,
    attentionGroups,
  } = dashboardData;

  const RAIL_LIST_LIMIT = 5;
  const VENDOR_LIST_LIMIT = 6;

  // Highest-risk snapshot: lowest scores first, unassessed vendors last.
  const topRiskVendors = [...portfolio]
    .sort(
      (firstVendor, secondVendor) =>
        (firstVendor.overallScore ?? Infinity) -
        (secondVendor.overallScore ?? Infinity),
    )
    .slice(0, VENDOR_LIST_LIMIT);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        icon={LayoutDashboard}
        title={translations("title")}
        description={translations("tracked", { count: portfolio.length })}
        actions={
          <>
            {canCreateVendor ? (
              <Button asChild variant="outline" size="sm">
                <Link href="/vendors/new">
                  <Plus aria-hidden="true" className="size-4" />
                  {translations("newVendor")}
                </Link>
              </Button>
            ) : null}
            {canViewAssessments ? (
              <Button asChild size="sm">
                <Link href="/assessments">
                  <ClipboardCheck aria-hidden="true" className="size-4" />
                  {translations("assessments")}
                </Link>
              </Button>
            ) : null}
            <Button asChild variant="outline" size="sm">
              <a href="/api/dashboard/report" download>
                <Download aria-hidden="true" className="size-4" />
                {translations("portfolioReport")}
              </a>
            </Button>
          </>
        }
      />

      {portfolio.length === 0 ? (
        <SectionCard flush>
          <EmptyState
            icon="vendors"
            title={translations("emptyTitle")}
            description={
              canCreateVendor
                ? translations("emptyCanCreate")
                : translations("emptyReadOnly")
            }
          />
          {canCreateVendor ? (
            <div className="pb-8 text-center">
              <Link
                href="/vendors/new"
                className="text-primary-text text-sm hover:underline"
              >
                {translations("addVendor")}
              </Link>
            </div>
          ) : null}
        </SectionCard>
      ) : (
        <>
          {/* Summary stats */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              label={translations("stats.vendors")}
              value={dashboardData.vendorCount}
              trend={vendorTrend}
              trendPolarity="neutral"
              icon={<Building2 className="size-4" />}
            />
            <ScoreStatCard
              label={translations("stats.averageScore")}
              score={dashboardData.averageScore}
              trend={scoreTrend}
              sparklineData={portfolioScoreTrend}
              icon={<Gauge className="size-4" />}
            />
            <StatCard
              label={translations("stats.openFindings")}
              value={dashboardData.openFindings}
              trend={findingTrend}
              trendPolarity="positive-down"
              icon={<AlertTriangle className="size-4" />}
              tone="danger"
            />
            <StatCard
              label={translations("stats.needsAttention")}
              value={dashboardData.needsAttention}
              icon={<ShieldAlert className="size-4" />}
              tone="warning"
            />
          </div>

          {/* Charts */}
          <DashboardCharts
            scoreDistribution={scoreDistribution}
            findingsBySeverity={findingSummary.openBySeverity}
            riskByTier={dashboardData.riskByTier}
            assessmentStatusCounts={dashboardData.assessmentStatusCounts}
          />

          {/* Insight rail: actionable lists side-by-side */}
          <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
            <AttentionGroups
              overdueGroups={attentionGroups.overdue}
              belowThresholdGroups={attentionGroups.belowThreshold}
              keyDates={upcoming}
              amberThreshold={attentionGroups.amberThreshold}
              unreviewedCount={notificationCounts.unreviewedSubmissions}
              clarificationCount={
                notificationCounts.clarificationsAwaitingVendor
              }
              failedEmailCount={notificationCounts.failedEmails}
            />

            {topDeficientControls.length > 0 ? (
              <SectionCard title={translations("topControls")}>
                <div className="flex flex-col gap-2">
                  {topDeficientControls
                    .slice(0, RAIL_LIST_LIMIT)
                    .map((item, i) => (
                      <div
                        key={i}
                        className="flex items-center gap-2 rounded-md border p-2"
                      >
                        <Badge
                          variant="outline"
                          className="shrink-0 font-mono text-xs"
                        >
                          {item.code}
                        </Badge>
                        <span className="min-w-0 flex-1 truncate text-xs">
                          {item.title}
                        </span>
                        <span className="text-muted-foreground shrink-0 text-xs tabular-nums">
                          {item.vendorCount}/{portfolio.length}
                        </span>
                      </div>
                    ))}
                  <Link
                    href="/risk-register"
                    className="text-muted-foreground hover:text-primary-text mt-1 inline-block text-xs"
                  >
                    {translations("viewRiskRegister")}
                  </Link>
                </div>
              </SectionCard>
            ) : null}

            {/* Highest-risk vendors (compact) */}
            <SectionCard
              title={translations("highestRisk")}
              actions={
                <Link
                  href="/vendors"
                  className="text-muted-foreground hover:text-primary-text text-xs font-normal"
                >
                  {translations("viewAllVendors")}
                </Link>
              }
            >
              <div className="flex flex-col divide-y rounded-lg border">
                {topRiskVendors.map((vendor) => (
                  <Link
                    key={vendor.id}
                    href={`/vendors/${vendor.id}`}
                    className="hover:bg-accent/40 flex items-center justify-between gap-4 p-3 transition-colors"
                  >
                    <div className="flex min-w-0 flex-col">
                      <span className="truncate text-sm font-medium">
                        {vendor.name}
                      </span>
                      <span className="text-muted-foreground truncate text-xs">
                        {vendor.latestAssessmentTitle ??
                          translations("noAssessments")}
                        {vendor.latestAssessmentDate
                          ? ` · ${dateFormatter.dateTime(
                              vendor.latestAssessmentDate,
                              {
                                day: "2-digit",
                                month: "short",
                                year: "numeric",
                              },
                            )}`
                          : ""}
                      </span>
                    </div>
                    <div className="flex shrink-0 items-center gap-3">
                      {vendor.overdueCount > 0 ? (
                        <Badge variant="destructive">
                          {translations("overdue", {
                            count: vendor.overdueCount,
                          })}
                        </Badge>
                      ) : vendor.tier ? (
                        <VendorTierBadge
                          tier={vendor.tier}
                          label={
                            commonTranslations.has(`tiers.${vendor.tier}`)
                              ? commonTranslations(`tiers.${vendor.tier}`)
                              : vendor.tier
                          }
                        />
                      ) : null}
                      <ScoreBadge score={vendor.overallScore} size="sm" />
                    </div>
                  </Link>
                ))}
              </div>
            </SectionCard>
          </div>

          {/* Assessment activity */}
          <AssessmentTimeline days={contributionDays} />
        </>
      )}
    </div>
  );
}
