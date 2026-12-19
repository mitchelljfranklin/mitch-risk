import type { Metadata } from "next";
import Link from "next/link";
import dynamicImport from "next/dynamic";
import {
  AlertTriangle,
  Building2,
  ClipboardCheck,
  Gauge,
  LayoutDashboard,
  Plus,
} from "lucide-react";
import { getTranslations } from "next-intl/server";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ScoreStatCard, StatCard } from "@/components/stat-card";
import { CoverageFreshnessCard } from "@/components/coverage-freshness-card";
import { OpenFindingsBySeverityCard } from "@/components/open-findings-by-severity-card";
import { RecentAssessmentsCard } from "@/components/dashboard-recent-assessments";
import { UpcomingReviewsCard } from "@/components/dashboard-upcoming-reviews";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { SectionCard } from "@/components/section-card";
import { requirePermission } from "@/lib/auth";
import { PERMISSIONS, hasPermission } from "@/lib/permissions";
import {
  getDashboardOverviewData,
  getDashboardVendorSummary,
  listRecentAssessmentActivityDates,
} from "@/lib/db/dashboard-overview";
import { buildScoreDeltaNote } from "@/lib/dashboard-overview";
import { getScoringSettings } from "@/lib/settings";

const RiskPostureCard = dynamicImport(
  () =>
    import("@/components/dashboard-risk-posture-card").then((module) => ({
      default: module.RiskPostureCard,
    })),
  {
    loading: () => <Skeleton className="h-[372px] w-full rounded-lg" />,
  },
);

const AssessmentTimeline = dynamicImport(
  () =>
    import("@/components/assessment-timeline").then((module) => ({
      default: module.AssessmentTimeline,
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
    const date = new Date(
      Date.UTC(
        today.getUTCFullYear(),
        today.getUTCMonth(),
        today.getUTCDate() - index,
      ),
    );
    const dateKey = date.toISOString().slice(0, 10);
    days.push({ date: dateKey, count: assessmentsByDay.get(dateKey) ?? 0 });
  }
  return days;
}

export default async function DashboardPage() {
  const user = await requirePermission(PERMISSIONS.VENDORS_VIEW);
  const translations = await getTranslations("Dashboard");
  const overviewTranslations = await getTranslations(
    "Dashboard.overview.stats",
  );
  const coverageTranslations = await getTranslations(
    "Dashboard.overview.coverage",
  );
  const canCreateVendor = hasPermission(
    user.permissions,
    PERMISSIONS.VENDORS_CREATE,
  );
  const canViewAssessments = hasPermission(
    user.permissions,
    PERMISSIONS.ASSESSMENTS_VIEW,
  );

  const oneYearAgo = new Date();
  oneYearAgo.setFullYear(oneYearAgo.getFullYear() - 1);

  const [overview, recentAssessmentDates, scoringSettings] = await Promise.all([
    canViewAssessments ? getDashboardOverviewData() : Promise.resolve(null),
    canViewAssessments
      ? listRecentAssessmentActivityDates(oneYearAgo)
      : Promise.resolve([]),
    getScoringSettings(),
  ]);
  const vendorSummary = overview ?? (await getDashboardVendorSummary());

  const contributionDays = generateContributionDays(recentAssessmentDates);
  let averageScoreNote = "";
  if (overview) {
    averageScoreNote = buildScoreDeltaNote(
      overview.averageScoreQuarterDeltaPoints,
      {
        noPriorQuarter: overviewTranslations("noPriorQuarter"),
        noChange: overviewTranslations("noChange"),
        scoreDelta: (delta) => overviewTranslations("scoreDelta", { delta }),
      },
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        icon={LayoutDashboard}
        title={translations("title")}
        description={translations("tracked", {
          count: vendorSummary.vendorCount,
        })}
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
          </>
        }
      />

      {vendorSummary.vendorCount === 0 ? (
        <SectionCard flush>
          <div className="py-2">
            <EmptyState
              icon="vendors"
              title={translations("emptyTitle")}
              description={
                canCreateVendor
                  ? translations("emptyCanCreate")
                  : translations("emptyReadOnly")
              }
              action={
                canCreateVendor ? (
                  <Button asChild size="sm">
                    <Link href="/vendors/new">
                      <Plus aria-hidden="true" className="size-4" />
                      {translations("addVendor")}
                    </Link>
                  </Button>
                ) : null
              }
            />
          </div>
        </SectionCard>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              label={overviewTranslations("vendorsMonitored")}
              value={vendorSummary.vendorCount}
              note={overviewTranslations("vendorsAdded", {
                count: vendorSummary.vendorsAddedThisQuarter,
              })}
              icon={<Building2 aria-hidden="true" className="size-4" />}
            />
            {overview ? (
              <>
                <StatCard
                  label={overviewTranslations("openFindings")}
                  value={overview.openFindings}
                  note={overviewTranslations("findingsClosed", {
                    count: overview.findingsClosedThisMonth,
                  })}
                  icon={<AlertTriangle aria-hidden="true" className="size-4" />}
                  tone="warning"
                />
                <StatCard
                  label={overviewTranslations("assessmentsInFlight")}
                  value={overview.assessmentsInFlight}
                  note={overviewTranslations("awaitingVendor", {
                    count: overview.awaitingVendor,
                  })}
                  icon={
                    <ClipboardCheck aria-hidden="true" className="size-4" />
                  }
                  tone="info"
                />
                <ScoreStatCard
                  label={overviewTranslations("averageScore")}
                  score={
                    overview.averageScorePercent === null
                      ? null
                      : overview.averageScorePercent / 100
                  }
                  note={averageScoreNote}
                  icon={<Gauge aria-hidden="true" className="size-4" />}
                  tone="accent"
                  thresholds={scoringSettings.ragThresholds}
                />
              </>
            ) : null}
          </div>

          {overview ? (
            <>
              <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(20rem,24rem)]">
                <div className="flex min-w-0 flex-col gap-4">
                  <RiskPostureCard
                    scoreTrend={overview.scoreTrend}
                    findingsTrend={overview.findingsTrend}
                    targetScorePercent={overview.targetScorePercent}
                    thresholds={scoringSettings.ragThresholds}
                  />
                  <RecentAssessmentsCard
                    assessments={overview.recentAssessments}
                    thresholds={scoringSettings.ragThresholds}
                    className="xl:flex-1"
                  />
                </div>
                <div className="flex min-w-0 flex-col gap-4">
                  <OpenFindingsBySeverityCard
                    findingsBySeverity={overview.openFindingsBySeverity}
                  />
                  <UpcomingReviewsCard reviews={overview.upcomingReviews} />
                  <CoverageFreshnessCard
                    coverage={overview.coverage}
                    labels={{
                      title: coverageTranslations("title"),
                      description: coverageTranslations("description"),
                      assessed: coverageTranslations("assessed"),
                      stale: coverageTranslations("stale"),
                      neverAssessed: coverageTranslations("neverAssessed"),
                      mapped: coverageTranslations("mapped"),
                      mappedHint: coverageTranslations("mappedHint"),
                      empty: coverageTranslations("empty"),
                      ofTotal: (covered, total) =>
                        coverageTranslations("ofTotal", { covered, total }),
                      rowLabel: (label, covered, total) =>
                        coverageTranslations("rowLabel", {
                          label,
                          covered,
                          total,
                        }),
                    }}
                  />
                </div>
              </div>

              <AssessmentTimeline days={contributionDays} />
            </>
          ) : null}
        </>
      )}
    </div>
  );
}
