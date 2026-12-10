import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import {
  AlertTriangle,
  Building2,
  Columns2,
  Plus,
  Send,
  SlidersHorizontal,
  Upload,
} from "lucide-react";
import { getFormatter, getTranslations } from "next-intl/server";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AutoSubmitSelect } from "@/components/auto-submit-select";
import { EmptyState } from "@/components/empty-state";
import { FilterBar } from "@/components/filter-bar";
import { FilterField } from "@/components/filter-field";
import { PageHeader } from "@/components/page-header";
import { Pagination } from "@/components/pagination";
import { ScoreBadge } from "@/components/score-badge";
import { SectionCard } from "@/components/section-card";
import { ViewToggle } from "@/components/view-toggle";
import { VendorsTable } from "./vendors-table";
import { VendorExportButton } from "@/components/vendor-export-button";
import { VendorTierBadge } from "@/components/vendor-tier-badge";
import { requirePermission } from "@/lib/auth";
import { PERMISSIONS, hasPermission } from "@/lib/permissions";
import { listVendors, VENDOR_SORTS, type VendorSort } from "@/lib/db/vendors";
import { getOpenFindingsSummaryByVendor } from "@/lib/db/findings";
import { VENDOR_TIERS } from "@/lib/schemas/vendor";
import { parseListView, VENDOR_VIEW_COOKIE } from "@/lib/view-preference";
import { buildBackParam } from "@/lib/nav";

export const dynamic = "force-dynamic";

const SEVERITY_DOT_CLASSES: Record<string, string> = {
  CRITICAL: "bg-[var(--rag-red)]",
  HIGH: "bg-[var(--rag-amber)]",
  MEDIUM: "bg-[var(--rag-blue)]",
  LOW: "bg-[var(--rag-green)]",
};

export async function generateMetadata(): Promise<Metadata> {
  const translations = await getTranslations("Vendors");
  return { title: translations("metaTitle") };
}

type VendorsPageProps = {
  searchParams: Promise<Record<string, string | undefined>>;
};

export default async function VendorsPage({ searchParams }: VendorsPageProps) {
  const user = await requirePermission(PERMISSIONS.VENDORS_VIEW);
  const translations = await getTranslations("Vendors");
  const commonTranslations = await getTranslations("Common");
  const dateFormatter = await getFormatter();
  const canCreateVendor = hasPermission(
    user.permissions,
    PERMISSIONS.VENDORS_CREATE,
  );
  const canSendAssessment = hasPermission(
    user.permissions,
    PERMISSIONS.ASSESSMENTS_CREATE,
  );
  const canViewFindings = hasPermission(
    user.permissions,
    PERMISSIONS.ASSESSMENTS_VIEW,
  );

  const searchParameters = await searchParams;
  const sort = (searchParameters.sort as VendorSort) || "name";
  const requestedPage = searchParameters.page
    ? Number.parseInt(searchParameters.page, 10)
    : 1;
  const page =
    Number.isFinite(requestedPage) && requestedPage > 0 ? requestedPage : 1;
  const { vendors, totalCount, pageSize } = await listVendors({
    query: searchParameters.query,
    tier: searchParameters.tier || undefined,
    sort,
    page,
  });
  const hasFilters =
    Boolean(searchParameters.query) || Boolean(searchParameters.tier);
  const backParam = buildBackParam("/vendors", searchParameters, [
    "query",
    "tier",
    "sort",
    "page",
  ]);

  const vendorIds = vendors.map((vendor) => vendor.id);
  const findingsSummaryByVendor = canViewFindings
    ? await getOpenFindingsSummaryByVendor(vendorIds)
    : {};

  const cookieStore = await cookies();
  const view = parseListView(cookieStore.get(VENDOR_VIEW_COOKIE)?.value);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        icon={Building2}
        title={translations("title")}
        description={translations("subtitle")}
        actions={
          <>
            {canViewFindings ? (
              <Button asChild variant="outline">
                <Link href="/vendors/compare">
                  <Columns2 aria-hidden="true" className="size-4" />
                  {translations("compare")}
                </Link>
              </Button>
            ) : null}
            <VendorExportButton
              currentVendors={vendors.map((vendor) => ({
                id: vendor.id,
                name: vendor.name,
                externalId: vendor.externalId ?? "",
                contactName: vendor.contactName ?? "",
                contactEmail: vendor.contactEmail,
                tier: vendor.tier,
                website: vendor.website,
                notes: vendor.notes,
                serviceDescription: vendor.serviceDescription,
                dataSensitivity: vendor.dataSensitivity,
                contractRenewalDate:
                  vendor.contractRenewalDate?.toISOString().slice(0, 10) ??
                  null,
                contractValue: vendor.contractValue,
                geographicRisk: vendor.geographicRisk,
                tags: vendor.tags ?? [],
              }))}
            />
            {canCreateVendor ? (
              <Button asChild variant="outline">
                <Link href="/vendors/import">
                  <Upload aria-hidden="true" className="size-4" />
                  {translations("import")}
                </Link>
              </Button>
            ) : null}
            {canSendAssessment ? (
              <Button asChild variant="outline">
                <Link href="/vendors/bulk-send">
                  <Send aria-hidden="true" className="size-4" />
                  {translations("bulkSend")}
                </Link>
              </Button>
            ) : null}
            {canCreateVendor ? (
              <Button asChild>
                <Link href="/vendors/new">
                  <Plus aria-hidden="true" className="size-4" />
                  {translations("newVendor")}
                </Link>
              </Button>
            ) : null}
          </>
        }
      />

      <FilterBar
        trailing={
          <ViewToggle
            value={view}
            cookieName={VENDOR_VIEW_COOKIE}
            ariaLabel={translations("viewAria")}
          />
        }
      >
        <FilterField label={translations("search")} htmlFor="query">
          <Input
            id="query"
            name="query"
            placeholder={translations("searchPlaceholder")}
            defaultValue={searchParameters.query ?? ""}
            className="w-48"
          />
        </FilterField>
        <FilterField label={translations("tier")} htmlFor="tier">
          <AutoSubmitSelect
            name="tier"
            defaultValue={searchParameters.tier ?? ""}
            key={`tier-${searchParameters.tier ?? ""}`}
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
            id="sort"
            className="w-48"
            ariaLabel={translations("sortAria")}
            options={Object.keys(VENDOR_SORTS).map((value) => ({
              value,
              label: translations(`sorts.${value}`),
            }))}
          />
        </FilterField>
        <Button type="submit" variant="outline" size="sm">
          <SlidersHorizontal aria-hidden="true" className="size-4" />
          {translations("filter")}
        </Button>
        {hasFilters ? (
          <Button asChild variant="ghost" size="sm">
            <Link href="/vendors">{translations("clear")}</Link>
          </Button>
        ) : null}
      </FilterBar>

      {vendors.length === 0 ? (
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
      ) : (
        <>
          {view === "cards" ? (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {vendors.map((vendor) => {
                const vendorFindings = findingsSummaryByVendor[vendor.id];
                return (
                  <Link
                    key={vendor.id}
                    href={`/vendors/${vendor.id}${backParam}`}
                  >
                    <SectionCard
                      className="hover:bg-accent/40 h-full transition-colors"
                      title={
                        <span className="block truncate">{vendor.name}</span>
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
                        {vendor.tags?.length > 0 ? (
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
                            <span>
                              {vendor.lastAssessedAt
                                ? translations("assessed", {
                                    date: dateFormatter.dateTime(
                                      vendor.lastAssessedAt,
                                      {
                                        day: "2-digit",
                                        month: "short",
                                        year: "numeric",
                                      },
                                    ),
                                  })
                                : translations("notAssessed")}
                            </span>
                            <span>
                              {translations("assessmentCount", {
                                count: vendor._count.assessments,
                              })}
                            </span>
                            {(vendorFindings?.openCount ?? 0) > 0 ? (
                              <span className="text-destructive flex items-center gap-1">
                                <AlertTriangle className="size-3" />
                                {translations("openFindingCount", {
                                  count: vendorFindings?.openCount ?? 0,
                                })}
                              </span>
                            ) : null}
                          </div>
                          <div className="flex flex-col items-end gap-1.5">
                            <ScoreBadge score={vendor.overallScore} size="lg" />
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
                        </div>
                      </div>
                    </SectionCard>
                  </Link>
                );
              })}
            </div>
          ) : (
            <VendorsTable
              vendors={vendors.map((vendor) => ({
                id: vendor.id,
                name: vendor.name,
                contactEmail: vendor.contactEmail,
                tier: vendor.tier,
                overallScore: vendor.overallScore,
              }))}
              backParam={backParam}
              initialSort={sort}
              page={page}
              pageSize={pageSize}
              totalCount={totalCount}
            />
          )}
          {view === "cards" ? (
            <Pagination
              page={page}
              pageSize={pageSize}
              totalCount={totalCount}
              itemLabel={translations("list.items")}
              showRange
            />
          ) : null}
        </>
      )}
    </div>
  );
}
