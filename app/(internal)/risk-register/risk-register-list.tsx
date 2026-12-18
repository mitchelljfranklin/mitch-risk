"use client";

import { type FormEvent } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CircleCheck,
  Clock,
  Download,
  Flag,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { AutoSubmitSelect } from "@/components/auto-submit-select";
import { BulkFindingsWrapper } from "@/components/bulk-findings-wrapper";
import { EmptyState } from "@/components/empty-state";
import { FilterBar } from "@/components/filter-bar";
import { FilterField } from "@/components/filter-field";
import { InfoCallout } from "@/components/info-callout";
import { PageHeader } from "@/components/page-header";
import { Pagination } from "@/components/pagination";
import { ProgressBar, type ProgressBarTone } from "@/components/progress-bar";
import { SectionCard } from "@/components/section-card";
import { StatCard } from "@/components/stat-card";
import { useErrorToast } from "@/hooks/use-error-toast";
import { useServerTable } from "@/hooks/use-server-table";
import { buildBackParam, replaceFilterQuery } from "@/lib/nav";
import {
  FINDING_SORTS,
  FINDING_STATUSES,
  type FindingSort,
} from "@/lib/schemas/assessment";
import {
  CUSTOMER_RESPONSIBILITY_STATUS_LABELS,
  CUSTOMER_RESPONSIBILITY_STATUS_STYLES,
} from "@/lib/schemas/certification";
import { RISK_WEIGHTS } from "@/lib/schemas/template";
import type { FindingSummary } from "@/lib/db/findings";
import type { ResponsibilityStatusSummary } from "@/lib/db/customer-responsibility";
import { cn } from "@/lib/utils";

import { fetchRegisterListAction } from "./actions";
import { type RegisterFilters, type RegisterResult } from "./register-data";

const RESPONSIBILITY_STATUS_PROGRESS: Record<
  string,
  { value: number; tone: ProgressBarTone }
> = {
  PENDING: { value: 0, tone: "muted" },
  IN_PROGRESS: { value: 50, tone: "accent" },
  COMPLETED: { value: 100, tone: "success" },
  NOT_APPLICABLE: { value: 100, tone: "muted" },
};

type RiskRegisterListProps = {
  initialResult: RegisterResult;
  initialFilters: RegisterFilters;
  canReview: boolean;
  canViewVendors: boolean;
  vendors: { id: string; name: string }[];
  summary: FindingSummary;
  responsibilitySummary: ResponsibilityStatusSummary | null;
};

export function RiskRegisterList({
  initialResult,
  initialFilters,
  canReview,
  canViewVendors,
  vendors,
  summary,
  responsibilitySummary,
}: RiskRegisterListProps) {
  const translations = useTranslations("RiskRegister");
  const commonTranslations = useTranslations("Common");
  const responsibilityTranslations = useTranslations(
    "Vendors.customerResponsibility",
  );
  const reportTranslations = useTranslations("Reports");
  const dateFormatter = useFormatter();
  const {
    result,
    filters,
    error: loadError,
    isPending,
    refresh,
    getLatestFilters,
    formResetKey,
  } = useServerTable<RegisterFilters, RegisterResult>({
    initialResult,
    initialFilters,
    load: (nextFilters, page) => fetchRegisterListAction(nextFilters, page),
    syncUrl,
  });
  useErrorToast(loadError, translations("error.description"));

  const showResponsibility = filters.responsibility === "1" && canViewVendors;
  const hasFilters = Boolean(
    filters.status ||
    filters.severity ||
    filters.vendorId ||
    filters.responsibilityStatus ||
    filters.sort !== "priority",
  );
  const findingsTotal =
    summary.open + summary.remediated + summary.riskAccepted;
  const responsibilityTotal = responsibilitySummary?.total ?? 0;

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
  const backParam = buildBackParam(
    "/risk-register",
    {
      status: filters.status,
      severity: filters.severity,
      vendorId: filters.vendorId,
      responsibility: filters.responsibility,
      responsibilityStatus: filters.responsibilityStatus,
      sort: filters.sort,
    },
    [
      "status",
      "severity",
      "vendorId",
      "responsibility",
      "responsibilityStatus",
      "sort",
    ],
  );
  const reportQuery = new URLSearchParams();
  if (!showResponsibility) {
    if (filters.status) reportQuery.set("status", filters.status);
    if (filters.severity) reportQuery.set("severity", filters.severity);
    if (canViewVendors && filters.vendorId) {
      reportQuery.set("vendorId", filters.vendorId);
    }
  }
  const reportHref = `/api/reports/risk-register${
    reportQuery.toString() ? `?${reportQuery.toString()}` : ""
  }`;
  const backSuffix = backParam ? `&${backParam.slice(1)}` : "";

  function syncUrl(nextFilters: RegisterFilters, nextPage: number) {
    replaceFilterQuery(
      {
        status: nextFilters.status,
        severity: nextFilters.severity,
        vendorId: nextFilters.vendorId,
        responsibility: nextFilters.responsibility,
        responsibilityStatus: nextFilters.responsibilityStatus,
        sort: nextFilters.sort === "priority" ? undefined : nextFilters.sort,
      },
      { page: nextPage },
    );
  }

  function formatDate(date: Date | string): string {
    return dateFormatter.dateTime(new Date(date), {
      day: "2-digit",
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    });
  }

  function readField(data: FormData, key: string): string | undefined {
    const value = data.get(key);
    return value === null ? undefined : String(value);
  }

  function handleFilterSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const latest = getLatestFilters();
    const sortValue = readField(data, "sort") as FindingSort | undefined;
    const responsibility =
      readField(data, "responsibility") ?? latest.responsibility;
    refresh(
      {
        status: readField(data, "status") ?? latest.status,
        severity: readField(data, "severity") ?? latest.severity,
        vendorId: readField(data, "vendorId") ?? latest.vendorId,
        sort: sortValue ?? latest.sort,
        responsibility,
        responsibilityStatus:
          responsibility === "1"
            ? (readField(data, "responsibilityStatus") ??
              latest.responsibilityStatus)
            : "",
      },
      1,
    );
  }

  function switchMode(nextMode: "1" | "") {
    if (nextMode === filters.responsibility) {
      return;
    }
    refresh(
      {
        status: "",
        severity: "",
        vendorId: filters.vendorId,
        sort: "priority",
        responsibility: nextMode,
        responsibilityStatus: "",
      },
      1,
    );
  }

  function clearFilters() {
    refresh(
      {
        status: "",
        severity: "",
        vendorId: "",
        sort: "priority",
        responsibility: filters.responsibility,
        responsibilityStatus: "",
      },
      1,
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        icon={showResponsibility ? ShieldCheck : Flag}
        title={
          <span className="flex flex-wrap items-center gap-2">
            {showResponsibility
              ? translations("views.responsibilities")
              : translations("title")}
            <Badge variant="secondary" className="text-xs">
              {showResponsibility
                ? translations("responsibility.badge")
                : translations("views.findings")}
            </Badge>
          </span>
        }
        description={
          showResponsibility
            ? translations("responsibility.subtitle")
            : filters.sort === "priority"
              ? translations("subtitleSorted")
              : translations("subtitle")
        }
        actions={
          !showResponsibility ? (
            <Button asChild variant="outline" size="sm">
              <a href={reportHref} download>
                <Download aria-hidden="true" className="size-4" />
                {reportTranslations("downloadRiskRegister")}
              </a>
            </Button>
          ) : null
        }
      />

      {canViewVendors ? (
        <div
          role="group"
          aria-label={translations("views.groupLabel")}
          className="bg-muted flex w-fit max-w-full flex-wrap items-center rounded-lg p-1"
        >
          {(
            [
              {
                value: "",
                label: translations("views.findings"),
                count: findingsTotal,
              },
              {
                value: "1",
                label: translations("views.responsibilities"),
                count: responsibilityTotal,
              },
            ] as const
          ).map((mode) => (
            <button
              key={mode.value || "findings"}
              type="button"
              aria-pressed={filters.responsibility === mode.value}
              onClick={() => switchMode(mode.value)}
              className={cn(
                "flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
                filters.responsibility === mode.value
                  ? "bg-card text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {mode.label}
              <Badge variant="secondary" className="text-xs tabular-nums">
                {mode.count}
              </Badge>
            </button>
          ))}
        </div>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {showResponsibility && responsibilitySummary ? (
          <>
            <StatCard
              label={responsibilityTranslations("statuses.PENDING")}
              value={responsibilitySummary.pending}
              note={translations("stats.pendingNote")}
              icon={<Clock aria-hidden="true" className="size-4" />}
              tone="warning"
            />
            <StatCard
              label={responsibilityTranslations("statuses.IN_PROGRESS")}
              value={responsibilitySummary.inProgress}
              note={translations("stats.inProgressNote")}
              icon={<Clock aria-hidden="true" className="size-4" />}
              tone="accent"
            />
            <StatCard
              label={responsibilityTranslations("statuses.COMPLETED")}
              value={responsibilitySummary.completed}
              note={translations("stats.completedNote")}
              icon={<CircleCheck aria-hidden="true" className="size-4" />}
              tone="success"
            />
            <StatCard
              label={responsibilityTranslations("statuses.NOT_APPLICABLE")}
              value={responsibilitySummary.notApplicable}
              note={translations("stats.notApplicableNote")}
              icon={<ShieldCheck aria-hidden="true" className="size-4" />}
              tone="neutral"
            />
          </>
        ) : (
          <>
            <StatCard
              label={translations("stats.open")}
              value={summary.open}
              note={translations("stats.openNote", {
                critical: summary.openBySeverity.CRITICAL,
                high: summary.openBySeverity.HIGH,
                mediumLow:
                  summary.openBySeverity.MEDIUM + summary.openBySeverity.LOW,
              })}
              icon={<AlertTriangle aria-hidden="true" className="size-4" />}
              tone="warning"
              href="/risk-register?status=OPEN"
            />
            <StatCard
              label={translations("stats.criticalOpen")}
              value={summary.openBySeverity.CRITICAL}
              note={translations("stats.criticalOpenNote")}
              icon={<ShieldAlert aria-hidden="true" className="size-4" />}
              tone="danger"
              href="/risk-register?status=OPEN&severity=CRITICAL"
            />
            <StatCard
              label={translations("stats.remediated")}
              value={summary.remediated}
              note={translations("stats.remediatedNote")}
              icon={<CircleCheck aria-hidden="true" className="size-4" />}
              tone="success"
              href="/risk-register?status=REMEDIATED"
            />
            <StatCard
              label={translations("stats.riskAccepted")}
              value={summary.riskAccepted}
              note={translations("stats.riskAcceptedNote")}
              icon={<ShieldCheck aria-hidden="true" className="size-4" />}
              tone="neutral"
              href="/risk-register?status=RISK_ACCEPTED"
            />
          </>
        )}
      </div>

      <InfoCallout
        title={
          showResponsibility
            ? responsibilityTranslations("howItWorksTitle")
            : translations("howFindingsTitle")
        }
      >
        {showResponsibility
          ? translations("responsibility.howBody")
          : translations("howFindingsBody")}
      </InfoCallout>

      <FilterBar
        key={formResetKey}
        onSubmit={handleFilterSubmit}
        trailing={
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={clearFilters}
            >
              {translations("filters.clear")}
            </Button>
            {!showResponsibility && result.mode === "findings" ? (
              <Pagination
                variant="inline"
                page={result.page}
                pageSize={result.pageSize}
                totalCount={result.totalCount}
                itemLabel={translations("items")}
                showRange
                onPageChange={(nextPage) =>
                  refresh(getLatestFilters(), nextPage)
                }
              />
            ) : null}
          </div>
        }
      >
        {showResponsibility ? (
          <FilterField
            label={translations("filters.status")}
            htmlFor="responsibilityStatus"
          >
            <AutoSubmitSelect
              name="responsibilityStatus"
              defaultValue={filters.responsibilityStatus}
              key={`responsibilityStatus-${filters.responsibilityStatus}`}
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
              defaultValue={filters.status}
              key={`status-${filters.status}`}
              emptyOptionLabel={translations("filters.allStatuses")}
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
              defaultValue={filters.severity}
              key={`severity-${filters.severity}`}
              emptyOptionLabel={translations("filters.allSeverities")}
              id="severity"
              className="w-40"
              ariaLabel={translations("filters.severityAriaLabel")}
              options={severityOptions}
            />
          </FilterField>
        ) : null}
        {canViewVendors ? (
          <FilterField
            label={translations("filters.vendor")}
            htmlFor="vendorId"
          >
            <AutoSubmitSelect
              name="vendorId"
              defaultValue={filters.vendorId}
              key={`vendorId-${filters.vendorId}`}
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
        ) : null}
        {!showResponsibility ? (
          <FilterField label={translations("filters.sort")} htmlFor="sort">
            <AutoSubmitSelect
              name="sort"
              defaultValue={filters.sort}
              key={`sort-${filters.sort}`}
              id="sort"
              className="w-56"
              ariaLabel={translations("filters.sortAriaLabel")}
              options={sortOptions}
            />
          </FilterField>
        ) : null}
      </FilterBar>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_280px] xl:items-start">
        <div
          aria-busy={isPending}
          className={isPending ? "pointer-events-none opacity-60" : undefined}
        >
          {!showResponsibility && result.mode === "findings" ? (
            result.findings.length === 0 && result.totalCount === 0 ? (
              <EmptyState
                icon="findings"
                title={
                  hasFilters
                    ? translations("emptyFilteredTitle")
                    : translations("emptyTitle")
                }
                description={
                  hasFilters
                    ? translations("emptyFiltered")
                    : translations("emptyDescription")
                }
                action={
                  hasFilters ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={clearFilters}
                    >
                      {translations("filters.clear")}
                    </Button>
                  ) : null
                }
              />
            ) : (
              <BulkFindingsWrapper
                key={`${result.page}-${filters.status}-${filters.severity}-${filters.vendorId}-${filters.sort}`}
                findings={result.findings}
                canReview={canReview}
                backParam={backParam}
              />
            )
          ) : null}

          {showResponsibility && result.mode === "responsibility" ? (
            result.actions.length === 0 ? (
              <EmptyState
                compact
                icon="frameworks"
                title={translations("views.responsibilities")}
                description={translations("responsibility.noMatch")}
                action={
                  hasFilters ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={clearFilters}
                    >
                      {translations("filters.clear")}
                    </Button>
                  ) : null
                }
              />
            ) : (
              <div className="flex flex-col gap-3">
                {result.actions.map((action) => {
                  const statusLabel = responsibilityTranslations.has(
                    `statuses.${action.status}`,
                  )
                    ? responsibilityTranslations(`statuses.${action.status}`)
                    : action.status;
                  const progress = RESPONSIBILITY_STATUS_PROGRESS[
                    action.status
                  ] ?? { value: 0, tone: "muted" as const };
                  return (
                    <section
                      key={action.id}
                      className="border-border/60 bg-card flex flex-wrap items-start justify-between gap-3 rounded-xl border p-4 shadow-sm"
                    >
                      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex min-w-0 flex-wrap items-center gap-2">
                            <Badge
                              variant="outline"
                              className="font-mono text-xs"
                            >
                              {action.controlCode}
                            </Badge>
                            <h2
                              dir="auto"
                              className="min-w-0 text-sm font-semibold"
                            >
                              {action.controlTitle}
                            </h2>
                          </div>
                          <Badge
                            className={
                              CUSTOMER_RESPONSIBILITY_STATUS_STYLES[
                                action.status as keyof typeof CUSTOMER_RESPONSIBILITY_STATUS_STYLES
                              ] ?? ""
                            }
                          >
                            {statusLabel}
                          </Badge>
                        </div>
                        <p className="text-muted-foreground flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs">
                          <Link
                            href={`/vendors/${action.vendorId}?tab=responsibilities${backSuffix}`}
                            dir="auto"
                            className="text-primary-text font-medium underline-offset-4 hover:underline"
                          >
                            {action.vendorName ??
                              translations("responsibility.vendorFallback")}
                          </Link>
                          {action.frameworkName ? (
                            <span>· {action.frameworkName}</span>
                          ) : null}
                          {action.assignedToName ? (
                            <span>
                              ·{" "}
                              {translations("responsibility.assignedTo", {
                                name: action.assignedToName,
                              })}
                            </span>
                          ) : null}
                          <span>
                            ·{" "}
                            {translations("responsibility.evidenceFiles", {
                              count: action.evidenceCount,
                            })}
                          </span>
                          <span>
                            ·{" "}
                            {translations("responsibility.updated", {
                              date: formatDate(action.updatedAt),
                            })}
                          </span>
                        </p>
                        {action.notes ? (
                          <p
                            dir="auto"
                            className="text-muted-foreground text-sm break-words"
                          >
                            {action.notes}
                          </p>
                        ) : null}
                        <ProgressBar
                          value={progress.value}
                          tone={progress.tone}
                          label={`${action.controlTitle}: ${statusLabel}`}
                          trackClassName="mt-1 h-1.5"
                        />
                      </div>
                    </section>
                  );
                })}
              </div>
            )
          ) : null}
        </div>

        {!showResponsibility ? (
          <aside className="min-w-0">
            <SectionCard
              title={translations("help.title")}
              description={translations("help.description")}
            >
              <div className="text-muted-foreground flex flex-col gap-2.5 text-xs leading-relaxed">
                <p>
                  <strong className="text-foreground">
                    {translations("help.priorityLabel")}
                  </strong>{" "}
                  — {translations("help.priorityBody")}
                </p>
                <p>
                  <strong className="text-foreground">
                    {translations("filters.severity")}
                  </strong>{" "}
                  — {translations("help.severityBody")}
                </p>
                <p>
                  <strong className="text-foreground">
                    {commonTranslations("findingStatuses.OPEN")}
                  </strong>{" "}
                  — {translations("help.openBody")}{" "}
                  <strong className="text-foreground">
                    {commonTranslations("findingStatuses.RISK_ACCEPTED")}
                  </strong>{" "}
                  — {translations("help.riskAcceptedBody")}
                </p>
              </div>
            </SectionCard>
          </aside>
        ) : null}
      </div>
    </div>
  );
}
