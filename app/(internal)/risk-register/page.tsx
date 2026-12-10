import Link from "next/link";
import {
  AlertTriangle,
  CircleCheck,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
} from "lucide-react";
import { getTranslations } from "next-intl/server";

import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { AutoSubmitSelect } from "@/components/auto-submit-select";
import { EmptyState } from "@/components/empty-state";
import { FilterBar } from "@/components/filter-bar";
import { FilterField } from "@/components/filter-field";
import { PageHeader } from "@/components/page-header";
import { Pagination } from "@/components/pagination";
import { SectionCard } from "@/components/section-card";
import { StatCard } from "@/components/stat-card";
import { BulkFindingsWrapper } from "@/components/bulk-findings-wrapper";
import { requirePermission } from "@/lib/auth";
import { PERMISSIONS, hasPermission } from "@/lib/permissions";
import {
  FINDING_SORTS,
  type FindingSort,
  getFindingSummary,
  listFindings,
} from "@/lib/db/findings";
import { listVendorOptions } from "@/lib/db/vendors";
import { FINDING_STATUSES } from "@/lib/schemas/assessment";
import { RISK_WEIGHTS } from "@/lib/schemas/template";
import { listAllResponsibilityActions } from "@/lib/db/customer-responsibility";
import {
  CUSTOMER_RESPONSIBILITY_STATUS_LABELS,
  CUSTOMER_RESPONSIBILITY_STATUS_STYLES,
} from "@/lib/schemas/certification";
import { buildBackParam } from "@/lib/nav";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  const translations = await getTranslations("RiskRegister");
  return { title: translations("metaTitle") };
}

type RiskRegisterPageProps = {
  searchParams: Promise<Record<string, string | undefined>>;
};

export default async function RiskRegisterPage({
  searchParams,
}: RiskRegisterPageProps) {
  const user = await requirePermission(PERMISSIONS.ASSESSMENTS_VIEW);
  const canReview = hasPermission(
    user.permissions,
    PERMISSIONS.ASSESSMENTS_REVIEW,
  );
  const canViewVendors = hasPermission(
    user.permissions,
    PERMISSIONS.VENDORS_VIEW,
  );
  const translations = await getTranslations("RiskRegister");
  const commonTranslations = await getTranslations("Common");
  const responsibilityTranslations = await getTranslations(
    "Vendors.customerResponsibility",
  );

  const searchParameters = await searchParams;
  const sort = (searchParameters.sort as FindingSort) || "priority";
  const pageNumber = searchParameters.page
    ? parseInt(searchParameters.page, 10) || 1
    : 1;

  const [{ findings, totalCount, pageSize }, summary, vendors] =
    await Promise.all([
      listFindings({
        status: searchParameters.status || undefined,
        severity: searchParameters.severity || undefined,
        vendorId: searchParameters.vendorId || undefined,
        sort,
        page: pageNumber,
      }),
      getFindingSummary(),
      listVendorOptions(),
    ]);

  const showResponsibility =
    searchParameters.responsibility === "1" && canViewVendors;
  const responsibilityActions = showResponsibility
    ? await listAllResponsibilityActions(
        searchParameters.vendorId || undefined,
        searchParameters.responsibilityStatus || undefined,
      )
    : [];

  const hasFilters = Boolean(
    searchParameters.status ||
    searchParameters.severity ||
    searchParameters.vendorId ||
    showResponsibility ||
    searchParameters.responsibilityStatus,
  );

  const backParam = buildBackParam("/risk-register", searchParameters, [
    "status",
    "severity",
    "vendorId",
    "responsibility",
    "responsibilityStatus",
    "sort",
    "page",
  ]);

  const statusOptions = FINDING_STATUSES.map((status) => ({
    value: status,
    label: commonTranslations.has(`findingStatuses.${status}`)
      ? commonTranslations(`findingStatuses.${status}`)
      : status,
  }));

  const severityOptions = RISK_WEIGHTS.map((severity) => ({
    value: severity,
    label: commonTranslations.has(`tiers.${severity}`)
      ? commonTranslations(`tiers.${severity}`)
      : severity,
  }));

  const sortOptions = FINDING_SORTS.map((value) => ({
    value,
    label: translations(`filters.sorts.${value}`),
  }));

  const responsibilityStatusOptions = Object.keys(
    CUSTOMER_RESPONSIBILITY_STATUS_LABELS,
  ).map((status) => ({
    value: status,
    label: responsibilityTranslations.has(`statuses.${status}`)
      ? responsibilityTranslations(`statuses.${status}`)
      : status,
  }));

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        icon={ShieldAlert}
        title={translations("title")}
        description={translations("subtitle")}
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label={translations("stats.open")}
          value={summary.open}
          icon={<AlertTriangle className="size-4" />}
          tone="warning"
        />
        <StatCard
          label={translations("stats.criticalOpen")}
          value={summary.openBySeverity.CRITICAL}
          icon={<ShieldAlert className="size-4" />}
          tone="danger"
        />
        <StatCard
          label={translations("stats.remediated")}
          value={summary.remediated}
          icon={<CircleCheck className="size-4" />}
          tone="success"
        />
        <StatCard
          label={translations("stats.riskAccepted")}
          value={summary.riskAccepted}
          icon={<ShieldCheck className="size-4" />}
          tone="neutral"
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
                <Link href="/risk-register">
                  {translations("filters.clear")}
                </Link>
              </Button>
            ) : null}
          </>
        }
      >
        {showResponsibility ? (
          <FilterField
            label={translations("filters.status")}
            htmlFor="responsibilityStatus"
          >
            <AutoSubmitSelect
              name="responsibilityStatus"
              defaultValue={searchParameters.responsibilityStatus ?? ""}
              key={`responsibilityStatus-${searchParameters.responsibilityStatus ?? ""}`}
              emptyOptionLabel={translations("filters.allResponsibility")}
              id="responsibilityStatus"
              className="w-48"
              ariaLabel={responsibilityTranslations("status")}
              options={responsibilityStatusOptions}
            />
          </FilterField>
        ) : (
          <FilterField label={translations("filters.status")} htmlFor="status">
            <AutoSubmitSelect
              name="status"
              defaultValue={searchParameters.status ?? ""}
              key={`status-${searchParameters.status ?? ""}`}
              emptyOptionLabel={translations("filters.allFindings")}
              id="status"
              className="w-40"
              ariaLabel={translations("filters.statusAriaLabel")}
              options={statusOptions}
            />
          </FilterField>
        )}
        {!showResponsibility ? (
          <FilterField
            label={translations("filters.severity")}
            htmlFor="severity"
          >
            <AutoSubmitSelect
              name="severity"
              defaultValue={searchParameters.severity ?? ""}
              key={`severity-${searchParameters.severity ?? ""}`}
              emptyOptionLabel={translations("filters.anySeverity")}
              id="severity"
              className="w-40"
              ariaLabel={translations("filters.severityAriaLabel")}
              options={severityOptions}
            />
          </FilterField>
        ) : null}
        <FilterField label={translations("filters.vendor")} htmlFor="vendorId">
          <AutoSubmitSelect
            name="vendorId"
            defaultValue={searchParameters.vendorId ?? ""}
            key={`vendorId-${searchParameters.vendorId ?? ""}`}
            emptyOptionLabel={translations("filters.allVendors")}
            id="vendorId"
            className="w-48"
            ariaLabel={translations("filters.vendorAriaLabel")}
            options={vendors.map((vendor) => ({
              value: vendor.id,
              label: vendor.name,
            }))}
          />
        </FilterField>
        {!showResponsibility ? (
          <FilterField label={translations("filters.sort")} htmlFor="sort">
            <AutoSubmitSelect
              name="sort"
              defaultValue={sort}
              key={`sort-${sort ?? ""}`}
              id="sort"
              className="w-40"
              ariaLabel={translations("filters.sortAriaLabel")}
              options={sortOptions}
            />
          </FilterField>
        ) : null}
        {canViewVendors ? (
          <FilterField
            label={translations("filters.show")}
            htmlFor="responsibility"
          >
            <AutoSubmitSelect
              name="responsibility"
              defaultValue={searchParameters.responsibility ?? ""}
              key={`responsibility-${searchParameters.responsibility ?? ""}`}
              emptyOptionLabel={translations("filters.findingsOnly")}
              id="responsibility"
              className="w-48"
              ariaLabel={translations("filters.responsibilityAriaLabel")}
              options={[
                {
                  value: "1",
                  label: translations("filters.customerResponsibility"),
                },
              ]}
            />
          </FilterField>
        ) : null}
      </FilterBar>

      {!showResponsibility ? (
        findings.length === 0 ? (
          hasFilters ? (
            <p className="text-muted-foreground text-sm">
              {translations("emptyFiltered")}
            </p>
          ) : (
            <EmptyState
              icon="findings"
              title={translations("emptyTitle")}
              description={translations("emptyDescription")}
            />
          )
        ) : (
          <>
            <BulkFindingsWrapper findings={findings} canReview={canReview} />
            <Pagination
              page={pageNumber}
              pageSize={pageSize}
              totalCount={totalCount}
              itemLabel={translations("items")}
              showRange
            />
          </>
        )
      ) : null}

      {showResponsibility ? (
        responsibilityActions.length === 0 ? (
          <p className="text-muted-foreground text-sm">
            {translations("responsibility.noMatch")}
          </p>
        ) : (
          <SectionCard title={translations("responsibility.title")} flush>
            <div className="flex flex-col divide-y">
              {responsibilityActions.map((action) => (
                <div
                  key={action.id}
                  className="flex items-center justify-between gap-3 p-4"
                >
                  <div className="flex min-w-0 flex-col">
                    <div className="flex items-center gap-1.5">
                      <Link
                        href={`/vendors/${action.vendorId}${backParam}`}
                        className="text-xs font-medium hover:underline"
                      >
                        {action.vendorName ??
                          translations("responsibility.vendorFallback")}
                      </Link>
                      <span className="text-muted-foreground font-mono text-xs">
                        {action.controlCode}
                      </span>
                    </div>
                    <span className="truncate text-sm">
                      {action.controlTitle}
                    </span>
                    {action.assignedToName ? (
                      <span className="text-muted-foreground text-xs">
                        {translations("responsibility.assignedTo", {
                          name: action.assignedToName,
                        })}
                      </span>
                    ) : null}
                  </div>
                  <Badge
                    className={
                      CUSTOMER_RESPONSIBILITY_STATUS_STYLES[
                        action.status as keyof typeof CUSTOMER_RESPONSIBILITY_STATUS_STYLES
                      ] ?? ""
                    }
                  >
                    {responsibilityTranslations.has(`statuses.${action.status}`)
                      ? responsibilityTranslations(`statuses.${action.status}`)
                      : action.status}
                  </Badge>
                </div>
              ))}
            </div>
          </SectionCard>
        )
      ) : null}
    </div>
  );
}
