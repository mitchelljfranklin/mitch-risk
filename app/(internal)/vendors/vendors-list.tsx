"use client";

import { type FormEvent, useRef, useState } from "react";
import Link from "next/link";
import { AlertTriangle, SlidersHorizontal } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AutoSubmitSelect } from "@/components/auto-submit-select";
import { EmptyState } from "@/components/empty-state";
import { FilterBar } from "@/components/filter-bar";
import { FilterField } from "@/components/filter-field";
import { ListPager } from "@/components/list-pager";
import { Pagination } from "@/components/pagination";
import { ScoreRing } from "@/components/score-ring";
import { SectionCard } from "@/components/section-card";
import { VendorTierBadge } from "@/components/vendor-tier-badge";
import { ViewToggle } from "@/components/view-toggle";
import { useErrorToast } from "@/hooks/use-error-toast";
import { useServerTable } from "@/hooks/use-server-table";
import { buildBackParam, replaceFilterQuery } from "@/lib/nav";
import { formatPercent, type ScoreThresholds } from "@/lib/utils";
import { LIST_PAGE_SIZES, serialiseListPageSize } from "@/lib/pagination";
import { parseVendorListFilters } from "@/lib/schemas/list-filters";
import {
  VENDOR_SORTS,
  VENDOR_TIERS,
  type VendorSort,
  vendorSortAllowed,
} from "@/lib/schemas/vendor";
import { VENDOR_VIEW_COOKIE, type ListView } from "@/lib/view-preference";

import {
  fetchVendorsAction,
  type VendorListQuery,
  type VendorListResult,
} from "./actions";
import { VendorsTable } from "./vendors-table";

const SEVERITY_DOT_CLASSES: Record<string, string> = {
  CRITICAL: "bg-[var(--rag-red)]",
  HIGH: "bg-[var(--rag-amber)]",
  MEDIUM: "bg-[var(--rag-blue)]",
  LOW: "bg-[var(--rag-green)]",
};

type VendorsListProps = {
  initialResult: VendorListResult;
  initialFilters: VendorListQuery;
  view: ListView;
  thresholds: ScoreThresholds;
  canViewAssessments: boolean;
};

export function VendorsList({
  initialResult,
  initialFilters,
  view,
  thresholds,
  canViewAssessments,
}: VendorsListProps) {
  const translations = useTranslations("Vendors");
  const listTranslations = useTranslations("Vendors.list");
  const commonTranslations = useTranslations("Common");
  const paginationTranslations = useTranslations("Common.pagination");
  const dateFormatter = useFormatter();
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
  } = useServerTable<VendorListQuery, VendorListResult>({
    initialResult,
    initialFilters,
    load: (nextFilters, nextPage) =>
      fetchVendorsAction({ ...nextFilters, page: nextPage }),
    syncUrl,
  });
  useErrorToast(loadError, translations("loadError"));

  const { vendors, findingsByVendor, totalCount, page, pageSize } = result;
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const sort = filters.sort;
  const hasFilters = Boolean(filters.query) || Boolean(filters.tier);
  const backParam = buildBackParam(
    "/vendors",
    {
      query: filters.query,
      tier: filters.tier,
      sort: sort === "name" ? undefined : sort,
      page: page > 1 ? String(page) : undefined,
      pageSize: serialiseListPageSize(filters.pageSize),
    },
    ["query", "tier", "sort", "page", "pageSize"],
  );
  const sortOptions = (Object.keys(VENDOR_SORTS) as VendorSort[])
    .filter((value) => vendorSortAllowed(value, canViewAssessments) === value)
    .map((value) => ({
      value,
      label: translations(`sorts.${value}`),
    }));

  function syncUrl(nextFilters: VendorListQuery, nextPage: number) {
    replaceFilterQuery(
      {
        query: nextFilters.query,
        tier: nextFilters.tier,
        sort: nextFilters.sort === "name" ? undefined : nextFilters.sort,
        pageSize: serialiseListPageSize(nextFilters.pageSize),
      },
      { page: nextPage },
    );
  }

  function readDraftFilters(): VendorListQuery {
    const form = filterFormRef.current;
    if (!form) {
      return getLatestFilters();
    }
    const data = new FormData(form);
    const rawFilters = {
      query: String(data.get("query") ?? ""),
      tier: String(data.get("tier") ?? ""),
      sort: String(data.get("sort") ?? sort),
      pageSize: Number(data.get("pageSize")),
    };
    const safeFilters = parseVendorListFilters({
      ...rawFilters,
      page: 1,
    });
    const filtersChanged =
      safeFilters.query !== rawFilters.query ||
      safeFilters.tier !== rawFilters.tier ||
      safeFilters.sort !== rawFilters.sort ||
      safeFilters.pageSize !== rawFilters.pageSize;
    if (filtersChanged) {
      setInputResetKey((current) => current + 1);
    }
    return {
      query: safeFilters.query,
      tier: safeFilters.tier,
      sort: safeFilters.sort,
      pageSize: safeFilters.pageSize,
    };
  }

  function handleFilterSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    refresh(readDraftFilters(), 1);
  }

  function changeSort(nextSort: VendorSort) {
    refresh({ ...readDraftFilters(), sort: nextSort }, 1);
  }

  function clearFilters() {
    refresh({ ...getLatestFilters(), query: "", tier: "", sort: "name" }, 1);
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
              {translations("filter")}
            </Button>
            {hasFilters ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={clearFilters}
              >
                {translations("clear")}
              </Button>
            ) : null}
            <ViewToggle
              value={view}
              cookieName={VENDOR_VIEW_COOKIE}
              ariaLabel={translations("viewAria")}
            />
            <ListPager
              page={page}
              totalPages={totalPages}
              disabled={isPending}
              onPageChange={(nextPage) => refresh(readDraftFilters(), nextPage)}
            />
          </>
        }
      >
        <FilterField label={translations("search")} htmlFor="query">
          <Input
            key={`query-${filters.query}`}
            id="query"
            name="query"
            placeholder={translations("searchPlaceholder")}
            defaultValue={filters.query}
            className="w-48"
          />
        </FilterField>
        <FilterField label={translations("tier")} htmlFor="tier">
          <AutoSubmitSelect
            name="tier"
            defaultValue={filters.tier}
            key={`tier-${filters.tier}`}
            emptyOptionLabel={translations("anyTier")}
            id="tier"
            className="w-40"
            ariaLabel={translations("filterTierAria")}
            options={VENDOR_TIERS.map((tier) => ({
              value: tier,
              label: commonTranslations(`tiers.${tier}`),
            }))}
          />
        </FilterField>
        <FilterField label={translations("sort")} htmlFor="sort">
          <AutoSubmitSelect
            name="sort"
            defaultValue={sort}
            key={`sort-${sort}`}
            id="sort"
            className="w-48"
            ariaLabel={translations("sortAria")}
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
        {vendors.length === 0 && totalCount === 0 ? (
          hasFilters ? (
            <p className="text-muted-foreground text-sm">
              {translations("noMatches")}
            </p>
          ) : (
            <EmptyState
              icon="vendors"
              title={translations("emptyTitle")}
              description={translations("emptyDescription")}
            />
          )
        ) : view === "cards" ? (
          <>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {vendors.map((vendor) => {
                const vendorFindings = findingsByVendor[vendor.id];
                const hasScore =
                  typeof vendor.overallScore === "number" &&
                  Number.isFinite(vendor.overallScore);
                const scoreLabel = `${listTranslations("score")}: ${
                  hasScore
                    ? formatPercent(vendor.overallScore ?? 0)
                    : translations("notAssessed")
                }`;
                return (
                  <Link
                    key={vendor.id}
                    href={`/vendors/${vendor.id}${backParam}`}
                    className="focus-visible:ring-ring focus-visible:ring-offset-background rounded-xl focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none"
                  >
                    <SectionCard
                      className="hover:bg-accent/40 h-full transition-colors"
                      title={
                        <span dir="auto" className="block truncate">
                          {vendor.name}
                        </span>
                      }
                      description={
                        <span className="block truncate">
                          {vendor.contactEmail}
                        </span>
                      }
                      actions={
                        vendor.tier ? (
                          <VendorTierBadge
                            tier={vendor.tier}
                            label={
                              commonTranslations.has(`tiers.${vendor.tier}`)
                                ? commonTranslations(`tiers.${vendor.tier}`)
                                : vendor.tier
                            }
                          />
                        ) : null
                      }
                    >
                      <div className="flex flex-col gap-3">
                        {vendor.tags.length > 0 ? (
                          <div className="flex flex-wrap gap-1">
                            {vendor.tags.map((tag) => (
                              <Badge
                                key={tag}
                                variant="secondary"
                                className="text-xs"
                              >
                                {tag}
                              </Badge>
                            ))}
                          </div>
                        ) : null}
                        <div className="flex items-end justify-between gap-2">
                          <div className="text-muted-foreground flex flex-col gap-0.5 text-xs">
                            {canViewAssessments ? (
                              <>
                                <span>
                                  {vendor.lastAssessedAt
                                    ? translations("assessed", {
                                        date: dateFormatter.dateTime(
                                          new Date(vendor.lastAssessedAt),
                                          {
                                            day: "2-digit",
                                            month: "short",
                                            year: "numeric",
                                            timeZone: "UTC",
                                          },
                                        ),
                                      })
                                    : translations("notAssessed")}
                                </span>
                                <span>
                                  {translations("assessmentCount", {
                                    count: vendor.assessmentCount,
                                  })}
                                </span>
                              </>
                            ) : null}
                            {(vendorFindings?.openCount ?? 0) > 0 ? (
                              <span className="text-destructive flex items-center gap-1">
                                <AlertTriangle
                                  aria-hidden="true"
                                  className="size-3"
                                />
                                {translations("openFindingCount", {
                                  count: vendorFindings?.openCount ?? 0,
                                })}
                              </span>
                            ) : null}
                          </div>
                          {canViewAssessments ? (
                            <div className="flex shrink-0 flex-col items-end gap-1.5">
                              <ScoreRing
                                score={vendor.overallScore}
                                thresholds={thresholds}
                                ariaLabel={scoreLabel}
                              />
                              {vendorFindings?.severityDots.length ? (
                                <div className="flex gap-0.5">
                                  {vendorFindings.severityDots.map(
                                    (severity, index) => (
                                      <span
                                        key={`${severity}-${index}`}
                                        className={`size-1.5 rounded-full ${
                                          SEVERITY_DOT_CLASSES[severity] ??
                                          "bg-muted-foreground"
                                        }`}
                                      />
                                    ),
                                  )}
                                </div>
                              ) : null}
                            </div>
                          ) : null}
                        </div>
                      </div>
                    </SectionCard>
                  </Link>
                );
              })}
            </div>
            <Pagination
              page={page}
              pageSize={pageSize}
              totalCount={totalCount}
              itemLabel={listTranslations("items")}
              showRange
              onPageChange={(nextPage) => refresh(readDraftFilters(), nextPage)}
            />
          </>
        ) : (
          <VendorsTable
            rows={vendors}
            backParam={backParam}
            sort={sort}
            onSortChange={changeSort}
            page={page}
            pageSize={pageSize}
            totalCount={totalCount}
            thresholds={thresholds}
            showAssessmentData={canViewAssessments}
            onPageChange={(nextPage) => refresh(readDraftFilters(), nextPage)}
          />
        )}
      </div>
    </div>
  );
}
