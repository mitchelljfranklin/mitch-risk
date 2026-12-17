import type { Metadata } from "next";
import Link from "next/link";
import {
  AlertTriangle,
  Building2,
  Download,
  Gauge,
  PieChart,
  ShieldAlert,
} from "lucide-react";
import { getTranslations } from "next-intl/server";

import {
  AssessmentStatusCard,
  RiskByTierCard,
} from "@/components/portfolio-breakdown-cards";
import { OpenFindingsBySeverityCard } from "@/components/open-findings-by-severity-card";
import { PortfolioNeedsAttention } from "@/components/portfolio-needs-attention";
import { PortfolioHealthCard } from "@/components/portfolio-health-card";
import {
  HighestRiskVendorsCard,
  TopDeficientControlsCard,
} from "@/components/portfolio-insights";
import { PortfolioObligationsCard } from "@/components/portfolio-obligations-card";
import { CoverageFreshnessCard } from "@/components/coverage-freshness-card";
import { InfoCallout } from "@/components/info-callout";
import { PageHeader } from "@/components/page-header";
import { StatCard } from "@/components/stat-card";
import { Button } from "@/components/ui/button";
import { summarizeAttention } from "@/lib/attention";
import { requirePermission } from "@/lib/auth";
import { PERMISSIONS, hasPermission } from "@/lib/permissions";
import { getDashboardData } from "@/lib/db/compliance";
import {
  getPortfolioCoverage,
  type DashboardCoverage,
} from "@/lib/db/dashboard-overview";
import { listUpcomingKeyDates } from "@/lib/db/dashboard";
import { getFindingSummary } from "@/lib/db/findings";
import { getScoringSettings } from "@/lib/settings";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const translations = await getTranslations("PortfolioOverview");
  return { title: translations("metaTitle") };
}

export default async function PortfolioOverviewPage() {
  const user = await requirePermission(PERMISSIONS.VENDORS_VIEW);
  const translations = await getTranslations("PortfolioOverview");
  const reportTranslations = await getTranslations("Reports");
  const canViewAssessments = hasPermission(
    user.permissions,
    PERMISSIONS.ASSESSMENTS_VIEW,
  );
  const canManageSettings = hasPermission(
    user.permissions,
    PERMISSIONS.SETTINGS_MANAGE,
  );

  const coverageTranslations = await getTranslations(
    "PortfolioOverview.coverage",
  );
  const [
    obligations,
    dashboardData,
    findingSummary,
    upcomingReassessments,
    scoringSettings,
    coverage,
  ] = await Promise.all([
    listUpcomingKeyDates(60, null, ["Certification", "Contract"]),
    canViewAssessments
      ? getDashboardData({ includeFailedEmails: canManageSettings })
      : Promise.resolve(null),
    canViewAssessments ? getFindingSummary() : Promise.resolve(null),
    canViewAssessments
      ? listUpcomingKeyDates(60, null, ["Reassessment"])
      : Promise.resolve([]),
    canViewAssessments ? getScoringSettings() : Promise.resolve(null),
    canViewAssessments
      ? getPortfolioCoverage()
      : Promise.resolve<DashboardCoverage | null>(null),
  ]);

  const attentionSummary = dashboardData
    ? summarizeAttention(dashboardData.attentionBreakdown)
    : { totalItems: 0, areas: 0 };

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        icon={PieChart}
        title={translations("title")}
        description={
          canViewAssessments
            ? translations("description")
            : translations("descriptionRestricted")
        }
        actions={
          <>
            <Button asChild variant="outline" size="sm">
              <a
                href="/api/dashboard/report"
                download
                aria-label={translations("downloadPdfAria")}
              >
                <Download aria-hidden="true" className="size-4" />
                {translations("downloadPdf")}
              </a>
            </Button>
            <Button asChild variant="outline" size="sm">
              <a href="/api/reports/obligations" download>
                <Download aria-hidden="true" className="size-4" />
                {reportTranslations("downloadObligations")}
              </a>
            </Button>
          </>
        }
      />

      {dashboardData && findingSummary && scoringSettings && coverage ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label={translations("summary.vendors")}
              value={dashboardData.vendorCount}
              icon={<Building2 className="size-4" />}
            />
            <StatCard
              label={translations("summary.averageScore")}
              value={
                dashboardData.averageScore === null
                  ? null
                  : Math.round(dashboardData.averageScore * 100)
              }
              format="percent"
              note={translations("summary.averageDefinition")}
              icon={<Gauge className="size-4" />}
              tone="accent"
            />
            <StatCard
              label={translations("summary.openFindings")}
              value={dashboardData.openFindings}
              note={translations("summary.criticalOpen", {
                count: findingSummary.openBySeverity.CRITICAL,
              })}
              icon={<AlertTriangle className="size-4" />}
              tone="danger"
            />
            <StatCard
              label={translations("summary.needsAttention")}
              value={attentionSummary.totalItems}
              note={translations("summary.attentionAreas", {
                count: attentionSummary.areas,
              })}
              icon={<ShieldAlert className="size-4" />}
              tone="warning"
            />
          </div>

          <div className="grid gap-4 xl:grid-cols-3">
            <div className="min-w-0 xl:col-span-2">
              <PortfolioNeedsAttention
                overdueGroups={dashboardData.attentionGroups.overdue}
                belowThresholdGroups={
                  dashboardData.attentionGroups.belowThreshold
                }
                keyDates={upcomingReassessments}
                amberThreshold={dashboardData.attentionGroups.amberThreshold}
                unreviewedCount={dashboardData.attentionBreakdown.unreviewed}
                clarificationCount={
                  dashboardData.attentionBreakdown.clarifications
                }
                failedEmailCount={dashboardData.attentionBreakdown.failedEmails}
                thresholds={scoringSettings.ragThresholds}
              />
            </div>
            <div className="min-w-0">
              <PortfolioObligationsCard items={obligations} />
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-2 2xl:grid-cols-3">
            <PortfolioHealthCard
              scoreDistribution={dashboardData.scoreDistribution}
              ragThresholds={{
                greenPercent: Math.round(
                  scoringSettings.ragThresholds.green * 100,
                ),
                amberPercent: Math.round(
                  scoringSettings.ragThresholds.amber * 100,
                ),
              }}
            />
            <RiskByTierCard riskByTier={dashboardData.riskByTier} />
            <div className="min-w-0 lg:col-span-2 2xl:col-span-1">
              <CoverageFreshnessCard
                coverage={coverage}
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
                actions={
                  <Link
                    href="/vendors"
                    className="text-muted-foreground hover:text-primary-text text-xs font-normal"
                  >
                    {coverageTranslations("viewVendors")}
                  </Link>
                }
              />
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <OpenFindingsBySeverityCard
              findingsBySeverity={findingSummary.openBySeverity}
            />
            <AssessmentStatusCard
              assessmentStatusCounts={dashboardData.assessmentStatusCounts}
            />
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <HighestRiskVendorsCard
              vendors={dashboardData.vendors}
              thresholds={scoringSettings.ragThresholds}
            />
            <TopDeficientControlsCard
              controls={dashboardData.topDeficientControls}
              totalVendors={dashboardData.vendorCount}
            />
          </div>
        </>
      ) : (
        <>
          <InfoCallout tone="warning" title={translations("restrictedTitle")}>
            {translations("restrictedBody")}
          </InfoCallout>
          <PortfolioObligationsCard items={obligations} />
        </>
      )}
    </div>
  );
}
