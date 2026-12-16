import type { Metadata } from "next";
import dynamicImport from "next/dynamic";
import { Download, PieChart } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { AttentionGroups } from "@/components/attention-groups";
import {
  HighestRiskVendorsCard,
  TopDeficientControlsCard,
} from "@/components/portfolio-insights";
import { PortfolioObligationsCard } from "@/components/portfolio-obligations-card";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { requirePermission } from "@/lib/auth";
import { PERMISSIONS, hasPermission } from "@/lib/permissions";
import { getDashboardData } from "@/lib/db/compliance";
import { listUpcomingKeyDates } from "@/lib/db/dashboard";
import { getFindingSummary } from "@/lib/db/findings";
import { getNotificationCounts } from "@/lib/db/notifications";

const PortfolioCharts = dynamicImport(
  () =>
    import("@/components/dashboard-charts").then((module) => ({
      default: module.DashboardCharts,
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

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const translations = await getTranslations("PortfolioOverview");
  return { title: translations("metaTitle") };
}

export default async function PortfolioOverviewPage() {
  const user = await requirePermission(PERMISSIONS.VENDORS_VIEW);
  const translations = await getTranslations("PortfolioOverview");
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
  ] = await Promise.all([
    listUpcomingKeyDates(60, 20, ["Certification", "Contract"]),
    canViewAssessments ? getDashboardData() : Promise.resolve(null),
    canViewAssessments ? getFindingSummary() : Promise.resolve(null),
    canViewAssessments
      ? listUpcomingKeyDates(60, 10, ["Reassessment"])
      : Promise.resolve([]),
    canViewAssessments ? getNotificationCounts() : Promise.resolve(null),
  ]);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        icon={PieChart}
        title={translations("title")}
        description={translations("description")}
        actions={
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
        }
      />

      {dashboardData && findingSummary && notificationCounts ? (
        <>
          <AttentionGroups
            overdueGroups={dashboardData.attentionGroups.overdue}
            belowThresholdGroups={dashboardData.attentionGroups.belowThreshold}
            keyDates={upcomingReassessments}
            amberThreshold={dashboardData.attentionGroups.amberThreshold}
            unreviewedCount={notificationCounts.unreviewedSubmissions}
            clarificationCount={notificationCounts.clarificationsAwaitingVendor}
            failedEmailCount={
              canManageSettings ? notificationCounts.failedEmails : 0
            }
          />

          <PortfolioCharts
            scoreDistribution={dashboardData.scoreDistribution}
            findingsBySeverity={findingSummary.openBySeverity}
            riskByTier={dashboardData.riskByTier}
            assessmentStatusCounts={dashboardData.assessmentStatusCounts}
          />

          <div className="grid gap-4 lg:grid-cols-2">
            <TopDeficientControlsCard
              controls={dashboardData.topDeficientControls}
              totalVendors={dashboardData.vendorCount}
            />
            <HighestRiskVendorsCard vendors={dashboardData.vendors} />
          </div>
        </>
      ) : null}

      <PortfolioObligationsCard items={obligations} />
    </div>
  );
}
