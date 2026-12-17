import type { Metadata } from "next";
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
  OpenFindingsBySeverityCard,
  RiskByTierCard,
} from "@/components/portfolio-breakdown-cards";
import { PortfolioNeedsAttention } from "@/components/portfolio-needs-attention";
import { PortfolioCoverageCard } from "@/components/portfolio-coverage-card";
import { PortfolioHealthCard } from "@/components/portfolio-health-card";
import {
  HighestRiskVendorsCard,
  TopDeficientControlsCard,
} from "@/components/portfolio-insights";
import { PortfolioObligationsCard } from "@/components/portfolio-obligations-card";
import { PageHeader } from "@/components/page-header";
import { StatCard } from "@/components/stat-card";
import { Button } from "@/components/ui/button";
import { requirePermission } from "@/lib/auth";
import { PERMISSIONS, hasPermission } from "@/lib/permissions";
import { getDashboardData } from "@/lib/db/compliance";
import {
  getPortfolioCoverage,
  type DashboardCoverage,
} from "@/lib/db/dashboard-overview";
import { listUpcomingKeyDates } from "@/lib/db/dashboard";
import { getFindingSummary } from "@/lib/db/findings";
import { getNotificationCounts } from "@/lib/db/notifications";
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

  const [
    obligations,
    dashboardData,
    findingSummary,
    upcomingReassessments,
    notificationCounts,
    scoringSettings,
    coverage,
  ] = await Promise.all([
    listUpcomingKeyDates(60, null, ["Certification", "Contract"]),
    canViewAssessments ? getDashboardData() : Promise.resolve(null),
    canViewAssessments ? getFindingSummary() : Promise.resolve(null),
    canViewAssessments
      ? listUpcomingKeyDates(60, null, ["Reassessment"])
      : Promise.resolve([]),
    canViewAssessments ? getNotificationCounts() : Promise.resolve(null),
    canViewAssessments ? getScoringSettings() : Promise.resolve(null),
    canViewAssessments
      ? getPortfolioCoverage()
      : Promise.resolve<DashboardCoverage | null>(null),
  ]);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        icon={PieChart}
        title={translations("title")}
        description={translations("description")}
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

      {dashboardData &&
      findingSummary &&
      notificationCounts &&
      scoringSettings &&
      coverage ? (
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
              value={dashboardData.needsAttention}
              note={translations("summary.overdue", {
                count: dashboardData.assessmentStatusCounts.OVERDUE ?? 0,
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
                unreviewedCount={notificationCounts.unreviewedSubmissions}
                clarificationCount={
                  notificationCounts.clarificationsAwaitingVendor
                }
                failedEmailCount={
                  canManageSettings ? notificationCounts.failedEmails : 0
                }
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
              <PortfolioCoverageCard coverage={coverage} />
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
        <PortfolioObligationsCard items={obligations} />
      )}
    </div>
  );
}
