import Link from "next/link";
import {
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Hourglass,
  MessageSquare,
  Plus,
  SlidersHorizontal,
} from "lucide-react";
import { getTranslations } from "next-intl/server";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AssessmentExportButton } from "@/components/assessment-export-button";
import { AutoSubmitSelect } from "@/components/auto-submit-select";
import { AssessmentsTable } from "./assessments-table";
import { EmptyState } from "@/components/empty-state";
import { FilterBar } from "@/components/filter-bar";
import { FilterField } from "@/components/filter-field";
import { PageHeader } from "@/components/page-header";
import { StatCard } from "@/components/stat-card";
import { requirePermission } from "@/lib/auth";
import { PERMISSIONS, hasPermission } from "@/lib/permissions";
import {
  getAssessmentProgressByIds,
  getAssessmentSummary,
  listAssessments,
  ASSESSMENT_SORTS,
} from "@/lib/db/assessments";
import {
  type AssessmentFilterInput,
  type AssessmentScope,
  buildAssessmentFilters,
  resolveAssessmentScope,
  resolveAssessmentSort,
} from "@/lib/assessment-filters";
import { ASSESSMENT_STATUS_LABELS } from "@/lib/schemas/assessment";
import { getVendor } from "@/lib/db/vendors";
import { buildBackParam } from "@/lib/nav";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  const translations = await getTranslations("Assessments.list");
  return { title: translations("title") };
}

type AssessmentsPageProps = {
  searchParams: Promise<Record<string, string | undefined>>;
};

export default async function AssessmentsPage({
  searchParams,
}: AssessmentsPageProps) {
  const user = await requirePermission(PERMISSIONS.ASSESSMENTS_VIEW);
  const translations = await getTranslations("Assessments.list");
  const newAssessmentTranslations = await getTranslations("Assessments.new");
  const commonTranslations = await getTranslations("Common");
  const searchParameters = await searchParams;
  const scope = resolveAssessmentScope(
    searchParameters.scope,
    searchParameters.overdue,
  );
  const sort = resolveAssessmentSort(searchParameters.sort);
  const pageNumber = searchParameters.page
    ? parseInt(searchParameters.page, 10) || 1
    : 1;
  const filters = buildAssessmentFilters(
    { ...searchParameters, scope, sort },
    user.id,
  );

  const [{ assessments, totalCount, pageSize }, summary] = await Promise.all([
    listAssessments({ ...filters, page: pageNumber }),
    getAssessmentSummary(),
  ]);
  const progressByAssessment = await getAssessmentProgressByIds(
    assessments.map((assessment) => assessment.id),
  );

  const canCreateAssessment = hasPermission(
    user.permissions,
    PERMISSIONS.ASSESSMENTS_CREATE,
  );
  const hasFilters =
    Boolean(filters.query) ||
    Boolean(filters.status) ||
    Boolean(filters.vendorId) ||
    Boolean(filters.fromDate) ||
    Boolean(filters.toDate) ||
    scope !== "all";

  const filteredVendorName = filters.vendorId
    ? ((await getVendor(filters.vendorId))?.name ?? null)
    : null;

  const backParam = buildBackParam(
    "/assessments",
    {
      query: filters.query,
      status: filters.status,
      vendorId: filters.vendorId,
      from: filters.fromDate,
      to: filters.toDate,
      scope: scope === "all" ? undefined : scope,
      sort,
    },
    ["query", "status", "vendorId", "from", "to", "scope", "sort", "page"],
  );

  const statusOptions = Object.keys(ASSESSMENT_STATUS_LABELS).map((status) => ({
    value: status,
    label: commonTranslations.has(`assessmentStatuses.${status}`)
      ? commonTranslations(`assessmentStatuses.${status}`)
      : status,
  }));

  const sortOptions = ASSESSMENT_SORTS.map((value) => ({
    value,
    label: translations(`sorts.${value}`),
  }));

  const exportFilters: AssessmentFilterInput = {
    query: filters.query,
    status: filters.status,
    vendorId: filters.vendorId,
    from: filters.fromDate,
    to: filters.toDate,
    scope,
    sort,
  };

  const scopeOptions: { value: AssessmentScope; label: string }[] = [
    { value: "all", label: translations("scope.all") },
    { value: "mine", label: translations("scope.mine") },
    { value: "overdue", label: translations("scope.overdue") },
  ];

  function scopeHref(targetScope: AssessmentScope): string {
    const params = new URLSearchParams();
    const activeFilters = {
      query: filters.query,
      status: filters.status,
      vendorId: filters.vendorId,
      from: filters.fromDate,
      to: filters.toDate,
      sort,
    };
    for (const [key, value] of Object.entries(activeFilters)) {
      if (value) {
        params.set(key, value);
      }
    }
    if (targetScope !== "all") {
      params.set("scope", targetScope);
    }
    const query = params.toString();
    return query ? `/assessments?${query}` : "/assessments";
  }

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
            <AssessmentExportButton
              filters={exportFilters}
              disabled={totalCount === 0}
            />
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

      <FilterBar
        trailing={
          <>
            <Button type="submit" variant="outline" size="sm">
              <SlidersHorizontal aria-hidden="true" className="size-4" />
              {translations("filters.apply")}
            </Button>
            {hasFilters ? (
              <Button asChild variant="ghost" size="sm">
                <Link href="/assessments">{translations("filters.clear")}</Link>
              </Button>
            ) : null}
            <div
              role="group"
              aria-label={translations("scope.label")}
              className="border-border/60 inline-flex items-center rounded-lg border p-0.5"
            >
              {scopeOptions.map((option) => (
                <Link
                  key={option.value}
                  href={scopeHref(option.value)}
                  aria-current={scope === option.value ? "page" : undefined}
                  className={cn(
                    "rounded-md px-3 py-1.5 text-sm font-medium",
                    scope === option.value
                      ? "bg-muted text-foreground"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {option.label}
                </Link>
              ))}
            </div>
          </>
        }
      >
        {scope !== "all" ? (
          <input type="hidden" name="scope" value={scope} />
        ) : null}
        <FilterField label={translations("filters.search")} htmlFor="query">
          <Input
            id="query"
            name="query"
            placeholder={translations("filters.searchPlaceholder")}
            defaultValue={filters.query ?? ""}
            className="w-48"
          />
        </FilterField>
        <FilterField label={translations("filters.status")} htmlFor="status">
          <AutoSubmitSelect
            name="status"
            defaultValue={filters.status ?? ""}
            key={`status-${filters.status ?? ""}`}
            emptyOptionLabel={translations("filters.allStatuses")}
            id="status"
            className="w-40"
            ariaLabel={translations("filters.statusAriaLabel")}
            options={statusOptions}
          />
        </FilterField>
        <FilterField label={translations("filters.from")} htmlFor="from">
          <Input
            id="from"
            name="from"
            type="date"
            defaultValue={filters.fromDate ?? ""}
            className="w-36"
          />
        </FilterField>
        <FilterField label={translations("filters.to")} htmlFor="to">
          <Input
            id="to"
            name="to"
            type="date"
            defaultValue={filters.toDate ?? ""}
            className="w-36"
          />
        </FilterField>
        <FilterField label={translations("filters.sort")} htmlFor="sort">
          <AutoSubmitSelect
            name="sort"
            defaultValue={sort}
            key={`sort-${sort ?? ""}`}
            id="sort"
            className="w-44"
            ariaLabel={translations("filters.sortAriaLabel")}
            options={sortOptions}
          />
        </FilterField>
      </FilterBar>

      {assessments.length === 0 ? (
        hasFilters ? (
          <p className="text-muted-foreground text-sm">
            {translations("emptyFiltered")}
          </p>
        ) : (
          <EmptyState
            icon="assessments"
            title={translations("emptyTitle")}
            description={translations("emptyDescription")}
          />
        )
      ) : (
        <AssessmentsTable
          assessments={assessments.map((assessment) => ({
            id: assessment.id,
            title: assessment.title,
            status: assessment.status,
            progress: progressByAssessment.get(assessment.id)?.percent ?? 0,
            score: assessment.score,
            dueDate: assessment.dueDate?.toISOString() ?? null,
            vendorId: assessment.vendorId,
            vendorName: assessment.vendor.name,
            vendorTier: assessment.vendor.tier,
            templateName: assessment.template?.name ?? null,
            templateVersion: assessment.template?.version ?? null,
            questionCount: assessment._count.questions,
          }))}
          backParam={backParam}
          initialSort={sort}
          page={pageNumber}
          pageSize={pageSize}
          totalCount={totalCount}
        />
      )}
    </div>
  );
}
