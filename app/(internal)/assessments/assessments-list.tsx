"use client";

import { type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { SlidersHorizontal } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AutoSubmitSelect } from "@/components/auto-submit-select";
import { EmptyState } from "@/components/empty-state";
import { FilterBar } from "@/components/filter-bar";
import { FilterField } from "@/components/filter-field";
import { useErrorToast } from "@/hooks/use-error-toast";
import { useServerTable } from "@/hooks/use-server-table";
import {
  type AssessmentListFilters,
  type AssessmentScope,
} from "@/lib/assessment-filters";
import { buildBackParam, replaceFilterQuery } from "@/lib/nav";
import {
  DEFAULT_LIST_PAGE_SIZE,
  LIST_PAGE_SIZES,
  resolveListPageSize,
} from "@/lib/pagination";
import {
  ASSESSMENT_SORTS,
  ASSESSMENT_STATUS_LABELS,
  type AssessmentSort,
} from "@/lib/schemas/assessment";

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
};

const ASSESSMENT_SCOPES: AssessmentScope[] = ["all", "mine", "overdue"];

export function AssessmentsList({
  initialResult,
  initialFilters,
}: AssessmentsListProps) {
  const translations = useTranslations("Assessments.list");
  const commonTranslations = useTranslations("Common");
  const paginationTranslations = useTranslations("Common.pagination");
  const router = useRouter();
  const {
    result,
    filters,
    error: loadError,
    isPending,
    refresh,
    getLatestFilters,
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
    },
    ["query", "status", "vendorId", "from", "to", "scope", "sort"],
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
        pageSize:
          nextFilters.pageSize === DEFAULT_LIST_PAGE_SIZE
            ? undefined
            : String(nextFilters.pageSize),
      },
      { page: nextPage, remove: ["overdue"] },
    );
  }

  function handleFilterSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    refresh(
      {
        ...getLatestFilters(),
        query: String(data.get("query") ?? "").trim(),
        status: String(data.get("status") ?? ""),
        from: String(data.get("from") ?? ""),
        to: String(data.get("to") ?? ""),
        sort: String(data.get("sort") ?? sort) as AssessmentSort,
        pageSize: resolveListPageSize(data.get("pageSize")?.toString()),
      },
      1,
    );
  }

  function changeScope(nextScope: AssessmentScope) {
    if (nextScope === scope) return;
    refresh({ ...getLatestFilters(), scope: nextScope }, 1);
  }

  function changeSort(nextSort: AssessmentSort) {
    refresh({ ...getLatestFilters(), sort: nextSort }, 1);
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
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={page <= 1}
                onClick={() => refresh(getLatestFilters(), page - 1)}
              >
                {paginationTranslations("previous")}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={page >= totalPages}
                onClick={() => refresh(getLatestFilters(), page + 1)}
              >
                {paginationTranslations("next")}
              </Button>
            </div>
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
        {rows.length === 0 ? (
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
            onSortChange={changeSort}
            page={page}
            pageSize={pageSize}
            totalCount={totalCount}
            onPageChange={(nextPage) => refresh(getLatestFilters(), nextPage)}
          />
        )}
      </div>
    </div>
  );
}
