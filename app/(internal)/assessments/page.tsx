import { coerceSearchParams, type RawSearchParams } from "@/lib/search-params";
import Link from "next/link";
import {
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Download,
  Hourglass,
  MessageSquare,
  Plus,
} from "lucide-react";
import { getTranslations } from "next-intl/server";

import { Button } from "@/components/ui/button";
import { AssessmentExportButton } from "@/components/assessment-export-button";
import { PageHeader } from "@/components/page-header";
import { StatCard } from "@/components/stat-card";
import { requirePermission } from "@/lib/auth";
import { PERMISSIONS, hasPermission } from "@/lib/permissions";
import { resolveListPageSize } from "@/lib/pagination";
import {
  getAssessmentProgressByIds,
  getAssessmentSummary,
  listAssessments,
} from "@/lib/db/assessments";
import {
  buildAssessmentFilters,
  resolveAssessmentScope,
  resolveAssessmentSort,
} from "@/lib/assessment-filters";
import { getVendor } from "@/lib/db/vendors";
import { getScoringSettings } from "@/lib/settings";

import { AssessmentsList } from "./assessments-list";
import { toAssessmentRows } from "./assessment-rows";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  const translations = await getTranslations("Assessments.list");
  return { title: translations("title") };
}

type AssessmentsPageProps = {
  searchParams: Promise<RawSearchParams>;
};

export default async function AssessmentsPage({
  searchParams,
}: AssessmentsPageProps) {
  const user = await requirePermission(PERMISSIONS.ASSESSMENTS_VIEW);
  const translations = await getTranslations("Assessments.list");
  const reportTranslations = await getTranslations("Reports");
  const newAssessmentTranslations = await getTranslations("Assessments.new");
  const searchParameters = coerceSearchParams(await searchParams);
  const canViewVendors = hasPermission(
    user.permissions,
    PERMISSIONS.VENDORS_VIEW,
  );
  const scope = resolveAssessmentScope(
    searchParameters.scope,
    searchParameters.overdue,
  );
  const sort = resolveAssessmentSort(searchParameters.sort);
  const pageNumber = searchParameters.page
    ? parseInt(searchParameters.page, 10) || 1
    : 1;
  const listPageSize = resolveListPageSize(searchParameters.pageSize);
  const filters = buildAssessmentFilters(
    { ...searchParameters, scope, sort },
    user.id,
    { canViewVendors },
  );

  const [
    { assessments, totalCount, page, pageSize },
    summary,
    scoringSettings,
  ] = await Promise.all([
    listAssessments({ ...filters, page: pageNumber, pageSize: listPageSize }),
    getAssessmentSummary(),
    getScoringSettings(),
  ]);
  const progressByAssessment = await getAssessmentProgressByIds(
    assessments.map((assessment) => assessment.id),
  );

  const canCreateAssessment =
    hasPermission(user.permissions, PERMISSIONS.ASSESSMENTS_CREATE) &&
    canViewVendors;

  const filteredVendorName = filters.vendorId
    ? ((await getVendor(filters.vendorId))?.name ?? null)
    : null;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        icon={ClipboardCheck}
        title={translations("title")}
        description={
          filteredVendorName
            ? translations("subtitleForVendor", {
                vendorName: filteredVendorName,
              })
            : translations("subtitle")
        }
        actions={
          <>
            <AssessmentExportButton />
            <Button asChild variant="outline" size="sm">
              <a href="/api/reports/assessment-operations" download>
                <Download aria-hidden="true" className="size-4" />
                {reportTranslations("downloadAssessmentOperations")}
              </a>
            </Button>
            {canCreateAssessment ? (
              <Button asChild>
                <Link href="/assessments/new">
                  <Plus aria-hidden="true" className="size-4" />
                  {newAssessmentTranslations("breadcrumb")}
                </Link>
              </Button>
            ) : null}
          </>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label={translations("cards.inProgress")}
          value={summary.inProgress.count}
          note={translations("cards.inProgressNote", {
            count: summary.inProgress.vendorCount,
          })}
          icon={<Clock aria-hidden="true" className="size-4" />}
          tone="accent"
        />
        <StatCard
          label={translations("cards.awaitingVendor")}
          value={summary.awaitingVendor.count}
          note={
            summary.awaitingVendor.oldestSentDays === null
              ? undefined
              : translations("cards.awaitingVendorNote", {
                  count: summary.awaitingVendor.oldestSentDays,
                })
          }
          icon={<Hourglass aria-hidden="true" className="size-4" />}
          tone="warning"
        />
        <StatCard
          label={translations("cards.underReview")}
          value={summary.underReview.count}
          note={translations("cards.underReviewNote", {
            count: summary.underReview.flaggedCount,
          })}
          icon={<MessageSquare aria-hidden="true" className="size-4" />}
          tone="info"
        />
        <StatCard
          label={translations("cards.completed")}
          value={summary.completed.count}
          note={translations("cards.completedNote")}
          icon={<CheckCircle2 aria-hidden="true" className="size-4" />}
          tone="success"
        />
      </div>

      <AssessmentsList
        initialResult={{
          rows: toAssessmentRows(assessments, progressByAssessment, {
            includeVendorTier: canViewVendors,
          }),
          totalCount,
          page,
          pageSize,
        }}
        initialFilters={{
          query: filters.query,
          status: filters.status,
          vendorId: filters.vendorId,
          from: filters.fromDate,
          to: filters.toDate,
          scope,
          sort,
          pageSize: listPageSize,
        }}
        canViewVendors={canViewVendors}
        thresholds={scoringSettings.ragThresholds}
      />
    </div>
  );
}
