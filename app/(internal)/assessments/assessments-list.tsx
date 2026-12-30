"use client";

import { type FormEvent, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { SlidersHorizontal } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AutoSubmitSelect } from "@/components/auto-submit-select";
import { EmptyState } from "@/components/empty-state";
import { FilterBar } from "@/components/filter-bar";
import { FilterField } from "@/components/filter-field";
import { ListPager } from "@/components/list-pager";
import { useErrorToast } from "@/hooks/use-error-toast";
import { useServerTable } from "@/hooks/use-server-table";
import {
  type AssessmentListFilters,
  type AssessmentScope,
} from "@/lib/assessment-filters";
import { buildBackParam, replaceFilterQuery } from "@/lib/nav";
import { LIST_PAGE_SIZES, serialiseListPageSize } from "@/lib/pagination";
import { type ScoreThresholds } from "@/lib/utils";
import {
  ASSESSMENT_SORTS,
  ASSESSMENT_STATUS_LABELS,
  type AssessmentSort,
} from "@/lib/schemas/assessment";
import { parseAssessmentListFilters } from "@/lib/schemas/list-filters";

import { fetchAssessmentRowsAction } from "./actions";
import { type AssessmentRow } from "./assessment-rows";
import { AssessmentsTable } from "./assessments-table";

type AssessmentListResult = {
  rows: AssessmentRow[];
  totalCount: number;
  page: number;
  pageSize: number;
};

type AssessmentsListProps = {
  initialResult: AssessmentListResult;
  initialFilters: AssessmentListFilters;
  canViewVendors: boolean;
  thresholds: ScoreThresholds;
};

const ASSESSMENT_SCOPES: AssessmentScope[] = ["all", "mine", "overdue"];

export function AssessmentsList({
  initialResult,
  initialFilters,
  canViewVendors,
  thresholds,
}: AssessmentsListProps) {
  const translations = useTranslations("Assessments.list");
  const commonTranslations = useTranslations("Common");
  const paginationTranslations = useTranslations("Common.pagination");
  const router = useRouter();
  const filterFormRef = useRef<HTMLFormElement>(null);
  const [inputResetKey, setInputResetKey] = useState(0);
  const {
    result,
    filters,
    error: loadError,
    isPending,
    refresh,
    getLatestFilters,
    formResetKey,
  } = useServerTable<AssessmentListFilters, AssessmentListResult>({
    initialResult,
    initialFilters,
    load: (nextFilters, nextPage) =>
      fetchAssessmentRowsAction({ ...nextFilters, page: nextPage }),
    syncUrl,
  });
  useErrorToast(loadError, translations("loadError"));

  const { rows, totalCount, page, pageSize } = result;
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const scope = filters.scope;
  const sort = filters.sort ?? "created";
  const hasFilters =
    Boolean(filters.query) ||
    Boolean(filters.status) ||
    Boolean(filters.vendorId) ||
    Boolean(filters.from) ||
    Boolean(filters.to) ||
    scope !== "all";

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
  const backParam = buildBackParam(
    "/assessments",
    {
      query: filters.query,
      status: filters.status,
      vendorId: filters.vendorId,
      from: filters.from,
      to: filters.to,
      scope: scope === "all" ? undefined : scope,
      sort,
      page: page > 1 ? String(page) : undefined,
      pageSize: serialiseListPageSize(filters.pageSize),
    },
    [
      "query",
      "status",
      "vendorId",
      "from",
      "to",
      "scope",
      "sort",
      "page",
      "pageSize",
    ],
  );

  function syncUrl(nextFilters: AssessmentListFilters, nextPage: number) {
    replaceFilterQuery(
      {
        query: nextFilters.query,
        status: nextFilters.status,
        vendorId: nextFilters.vendorId,
        from: nextFilters.from,
        to: nextFilters.to,
        scope: nextFilters.scope === "all" ? undefined : nextFilters.scope,
        sort: nextFilters.sort === "created" ? undefined : nextFilters.sort,
        pageSize: serialiseListPageSize(nextFilters.pageSize),
      },
      { page: nextPage, remove: ["overdue"] },
    );
  }

  function readDraftFilters(): AssessmentListFilters {
    const form = filterFormRef.current;
    const latest = getLatestFilters();
    if (!form) {
      return latest;
    }
    const data = new FormData(form);
    const rawFilters = {
      query: String(data.get("query") ?? ""),
      status: String(data.get("status") ?? ""),
      from: String(data.get("from") ?? ""),
      to: String(data.get("to") ?? ""),
      sort: String(data.get("sort") ?? sort),
      pageSize: Number(data.get("pageSize")),
    };
    const safeFilters = parseAssessmentListFilters({
      ...rawFilters,
      vendorId: latest.vendorId,
      scope: latest.scope,
      page: 1,
    });
    const filtersChanged =
      (safeFilters.query ?? "") !== rawFilters.query ||
      (safeFilters.status ?? "") !== rawFilters.status ||
      (safeFilters.from ?? "") !== rawFilters.from ||
      (safeFilters.to ?? "") !== rawFilters.to ||
      safeFilters.sort !== rawFilters.sort ||
      safeFilters.pageSize !== rawFilters.pageSize;
    if (filtersChanged) {
      setInputResetKey((current) => current + 1);
    }
    return {
      query: safeFilters.query,
      status: safeFilters.status,
      vendorId: safeFilters.vendorId,
      from: safeFilters.from,
      to: safeFilters.to,
      scope: safeFilters.scope,
      sort: safeFilters.sort,
      pageSize: safeFilters.pageSize,
    };
  }

  function handleFilterSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    refresh(readDraftFilters(), 1);
  }

  function changeScope(nextScope: AssessmentScope) {
    if (nextScope === scope) return;
    refresh({ ...readDraftFilters(), scope: nextScope }, 1);
  }

  function changeSort(nextSort: AssessmentSort) {
    refresh({ ...readDraftFilters(), sort: nextSort }, 1);
  }

  function clearFilters() {
    const latest = getLatestFilters();
    if (latest.vendorId) {
      router.push("/assessments");
      return;
    }

    refresh(
      {
        ...latest,
        query: "",
        status: "",
        from: "",
        to: "",
        sort: "created",
        scope: "all",
      },
      1,
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <FilterBar
        ref={filterFormRef}
        key={`${formResetKey}:${inputResetKey}`}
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
            <div
              role="group"
              aria-label={translations("scope.label")}
              className="border-border/60 inline-flex items-center rounded-lg border p-0.5"
            >
              {ASSESSMENT_SCOPES.map((option) => (
                <Button
                  key={option}
                  type="button"
                  size="sm"
                  variant={scope === option ? "secondary" : "ghost"}
                  className="h-7 px-2.5"
                  aria-pressed={scope === option}
                  onClick={() => changeScope(option)}
                >
                  {translations(`scope.${option}`)}
                </Button>
              ))}
            </div>
            <ListPager
              page={page}
              totalPages={totalPages}
              disabled={isPending}
              onPageChange={(nextPage) => refresh(readDraftFilters(), nextPage)}
            />
          </>
        }
      >
        <FilterField label={translations("filters.search")} htmlFor="query">
          <Input
            key={`query-${filters.query ?? ""}`}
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
            key={`from-${filters.from ?? ""}`}
            id="from"
            name="from"
            type="date"
            defaultValue={filters.from ?? ""}
            className="w-36"
          />
        </FilterField>
        <FilterField label={translations("filters.to")} htmlFor="to">
          <Input
            key={`to-${filters.to ?? ""}`}
            id="to"
            name="to"
            type="date"
            defaultValue={filters.to ?? ""}
            className="w-36"
          />
        </FilterField>
        <FilterField label={translations("filters.sort")} htmlFor="sort">
          <AutoSubmitSelect
            name="sort"
            defaultValue={sort}
            key={`sort-${sort}`}
            id="sort"
            className="w-44"
            ariaLabel={translations("filters.sortAriaLabel")}
            options={sortOptions}
          />
        </FilterField>
        <FilterField label={paginationTranslations("rows")} htmlFor="pageSize">
          <AutoSubmitSelect
            name="pageSize"
            defaultValue={String(filters.pageSize)}
            key={`pageSize-${filters.pageSize}`}
            id="pageSize"
            className="w-24"
            ariaLabel={paginationTranslations("rows")}
            options={LIST_PAGE_SIZES.map((size) => ({
              value: String(size),
              label: String(size),
            }))}
          />
        </FilterField>
      </FilterBar>

      <div
        aria-busy={isPending}
        className={isPending ? "pointer-events-none opacity-60" : undefined}
      >
        {rows.length === 0 && totalCount === 0 ? (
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
            rows={rows}
            backParam={backParam}
            sort={sort}
            canViewVendors={canViewVendors}
            thresholds={thresholds}
            onSortChange={changeSort}
            page={page}
            pageSize={pageSize}
            totalCount={totalCount}
            onPageChange={(nextPage) => refresh(readDraftFilters(), nextPage)}
          />
        )}
      </div>
    </div>
  );
}
