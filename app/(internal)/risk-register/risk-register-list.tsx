"use client";

import { type FormEvent } from "react";
import Link from "next/link";
import { SlidersHorizontal } from "lucide-react";
import { useTranslations } from "next-intl";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { AutoSubmitSelect } from "@/components/auto-submit-select";
import { BulkFindingsWrapper } from "@/components/bulk-findings-wrapper";
import { EmptyState } from "@/components/empty-state";
import { FilterBar } from "@/components/filter-bar";
import { FilterField } from "@/components/filter-field";
import { Pagination } from "@/components/pagination";
import { SectionCard } from "@/components/section-card";
import { useErrorToast } from "@/hooks/use-error-toast";
import { useServerTable } from "@/hooks/use-server-table";
import { buildBackParam } from "@/lib/nav";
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

import { fetchRegisterListAction } from "./actions";
import { type RegisterFilters, type RegisterResult } from "./register-data";

type RiskRegisterListProps = {
  initialResult: RegisterResult;
  initialFilters: RegisterFilters;
  canReview: boolean;
  canViewVendors: boolean;
  vendors: { id: string; name: string }[];
};

export function RiskRegisterList({
  initialResult,
  initialFilters,
  canReview,
  canViewVendors,
  vendors,
}: RiskRegisterListProps) {
  const translations = useTranslations("RiskRegister");
  const commonTranslations = useTranslations("Common");
  const responsibilityTranslations = useTranslations(
    "Vendors.customerResponsibility",
  );
  const {
    result,
    filters,
    error: loadError,
    isPending,
    refresh,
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
    showResponsibility ||
    filters.responsibilityStatus,
  );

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

  function syncUrl(nextFilters: RegisterFilters, nextPage: number) {
    const params = new URLSearchParams(window.location.search);
    const values: [string, string | undefined][] = [
      ["status", nextFilters.status],
      ["severity", nextFilters.severity],
      ["vendorId", nextFilters.vendorId],
      ["responsibility", nextFilters.responsibility],
      ["responsibilityStatus", nextFilters.responsibilityStatus],
      ["sort", nextFilters.sort === "priority" ? undefined : nextFilters.sort],
    ];
    for (const [key, value] of values) {
      if (value) params.set(key, value);
      else params.delete(key);
    }
    if (nextPage > 1) params.set("page", String(nextPage));
    else params.delete("page");
    const query = params.toString();
    window.history.replaceState(
      null,
      "",
      `${window.location.pathname}${query ? `?${query}` : ""}`,
    );
  }

  function readField(data: FormData, key: string): string | undefined {
    const value = data.get(key);
    return value === null ? undefined : String(value);
  }

  function handleFilterSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const sortValue = readField(data, "sort") as FindingSort | undefined;
    const responsibility =
      readField(data, "responsibility") ?? filters.responsibility;
    refresh(
      {
        status: readField(data, "status") ?? filters.status,
        severity: readField(data, "severity") ?? filters.severity,
        vendorId: readField(data, "vendorId") ?? filters.vendorId,
        sort: sortValue ?? filters.sort,
        responsibility,
        responsibilityStatus:
          responsibility === "1"
            ? (readField(data, "responsibilityStatus") ??
              filters.responsibilityStatus)
            : "",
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
        responsibility: "",
        responsibilityStatus: "",
      },
      1,
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <FilterBar
        onSubmit={handleFilterSubmit}
        trailing={
          <>
            <Button type="submit" variant="outline" size="sm">
              <SlidersHorizontal aria-hidden="true" className="size-4" />
              {translations("filters.apply")}
            </Button>
            {hasFilters ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={clearFilters}
              >
                {translations("filters.clear")}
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
              defaultValue={filters.severity}
              key={`severity-${filters.severity}`}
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
        {!showResponsibility ? (
          <FilterField label={translations("filters.sort")} htmlFor="sort">
            <AutoSubmitSelect
              name="sort"
              defaultValue={filters.sort}
              key={`sort-${filters.sort}`}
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
              defaultValue={filters.responsibility}
              key={`responsibility-${filters.responsibility}`}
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

      <div
        aria-busy={isPending}
        className={isPending ? "pointer-events-none opacity-60" : undefined}
      >
        {!showResponsibility && result.mode === "findings" ? (
          result.findings.length === 0 ? (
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
            <div className="flex flex-col gap-3">
              <BulkFindingsWrapper
                findings={result.findings}
                canReview={canReview}
              />
              <Pagination
                page={result.page}
                pageSize={result.pageSize}
                totalCount={result.totalCount}
                itemLabel={translations("items")}
                showRange
                onPageChange={(nextPage) => refresh(filters, nextPage)}
              />
            </div>
          )
        ) : null}

        {showResponsibility && result.mode === "responsibility" ? (
          result.actions.length === 0 ? (
            <p className="text-muted-foreground text-sm">
              {translations("responsibility.noMatch")}
            </p>
          ) : (
            <SectionCard title={translations("responsibility.title")} flush>
              <div className="flex flex-col divide-y">
                {result.actions.map((action) => (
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
                      {responsibilityTranslations.has(
                        `statuses.${action.status}`,
                      )
                        ? responsibilityTranslations(
                            `statuses.${action.status}`,
                          )
                        : action.status}
                    </Badge>
                  </div>
                ))}
              </div>
            </SectionCard>
          )
        ) : null}
      </div>
    </div>
  );
}
