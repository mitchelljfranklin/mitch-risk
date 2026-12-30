import { coerceSearchParams, type RawSearchParams } from "@/lib/search-params";
import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Columns2,
  Gauge,
  Plus,
  Send,
  Upload,
} from "lucide-react";
import { getTranslations } from "next-intl/server";

import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/page-header";
import { StatCard } from "@/components/stat-card";
import { VendorExportButton } from "@/components/vendor-export-button";
import { requirePermission } from "@/lib/auth";
import { PERMISSIONS, hasPermission } from "@/lib/permissions";
import {
  countAllVendors,
  getVendorListStats,
  listVendors,
} from "@/lib/db/vendors";
import { buildScoreDeltaNote } from "@/lib/dashboard-overview";
import {
  getFindingSummary,
  getOpenFindingsSummaryByVendor,
} from "@/lib/db/findings";
import { parseVendorListFilters } from "@/lib/schemas/list-filters";
import { vendorSortAllowed } from "@/lib/schemas/vendor";
import { getScoringSettings } from "@/lib/settings";
import { parseListView, VENDOR_VIEW_COOKIE } from "@/lib/view-preference";

import { VendorsList } from "./vendors-list";
import { toVendorRows } from "./vendor-rows";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const translations = await getTranslations("Vendors");
  return { title: translations("metaTitle") };
}

type VendorsPageProps = {
  searchParams: Promise<RawSearchParams>;
};

export default async function VendorsPage({ searchParams }: VendorsPageProps) {
  const user = await requirePermission(PERMISSIONS.VENDORS_VIEW);
  const translations = await getTranslations("Vendors");
  const statsTranslations = await getTranslations("Vendors.stats");
  const canCreateVendor = hasPermission(
    user.permissions,
    PERMISSIONS.VENDORS_CREATE,
  );
  const canImportVendors =
    canCreateVendor ||
    hasPermission(user.permissions, PERMISSIONS.VENDORS_EDIT);
  const canSendAssessment = hasPermission(
    user.permissions,
    PERMISSIONS.ASSESSMENTS_CREATE,
  );
  const canViewFindings = hasPermission(
    user.permissions,
    PERMISSIONS.ASSESSMENTS_VIEW,
  );

  const searchParameters = coerceSearchParams(await searchParams);
  const parsedFilters = parseVendorListFilters({
    query: searchParameters.query,
    tier: searchParameters.tier,
    sort: searchParameters.sort,
    pageSize: searchParameters.pageSize,
    page: searchParameters.page,
  });
  const safeFilters = {
    ...parsedFilters,
    sort: vendorSortAllowed(parsedFilters.sort, canViewFindings),
  };

  const [
    { vendors, totalCount, page: resolvedPage, pageSize },
    vendorStats,
    allVendorCount,
    findingSummary,
    scoringSettings,
  ] = await Promise.all([
    listVendors({
      query: safeFilters.query || undefined,
      tier: safeFilters.tier || undefined,
      sort: safeFilters.sort,
      page: safeFilters.page,
      pageSize: safeFilters.pageSize,
    }),
    canViewFindings ? getVendorListStats() : Promise.resolve(null),
    canViewFindings ? Promise.resolve(null) : countAllVendors(),
    canViewFindings ? getFindingSummary() : Promise.resolve(null),
    getScoringSettings(),
  ]);
  const totalVendorCount = vendorStats
    ? vendorStats.totalVendors
    : (allVendorCount ?? totalCount);
  const findingsByVendor = canViewFindings
    ? await getOpenFindingsSummaryByVendor(vendors.map((vendor) => vendor.id))
    : {};

  const averageScoreNote =
    !vendorStats || vendorStats.averageScorePercent === null
      ? undefined
      : buildScoreDeltaNote(vendorStats.averageScoreQuarterDeltaPoints, {
          noPriorQuarter: statsTranslations("noPriorQuarter"),
          noChange: statsTranslations("noChange"),
          scoreDelta: (delta) => statsTranslations("scoreDelta", { delta }),
        });
  const showOpenFindingsCard = canViewFindings && findingSummary !== null;
  const criticalOrHighOpen = findingSummary
    ? findingSummary.openBySeverity.CRITICAL +
      findingSummary.openBySeverity.HIGH
    : 0;
  const openFindingsNote =
    findingSummary && criticalOrHighOpen > 0
      ? statsTranslations("openFindingsNote", {
          critical: findingSummary.openBySeverity.CRITICAL,
          high: findingSummary.openBySeverity.HIGH,
        })
      : undefined;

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
            <VendorExportButton />
            {canImportVendors ? (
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

      <div
        className={`grid gap-4 sm:grid-cols-2 ${
          showOpenFindingsCard
            ? "xl:grid-cols-4"
            : vendorStats
              ? "xl:grid-cols-3"
              : "xl:grid-cols-1"
        }`}
      >
        <StatCard
          label={statsTranslations("totalVendors")}
          value={totalVendorCount}
          note={
            vendorStats
              ? statsTranslations("addedThisQuarter", {
                  count: vendorStats.vendorsAddedThisQuarter,
                })
              : undefined
          }
          icon={<Building2 aria-hidden="true" className="size-4" />}
          tone="accent"
        />
        {vendorStats ? (
          <>
            <StatCard
              label={statsTranslations("assessed")}
              value={vendorStats.assessedVendors}
              note={statsTranslations("neverAssessedCount", {
                count: vendorStats.neverAssessedVendors,
              })}
              icon={<CheckCircle2 aria-hidden="true" className="size-4" />}
              tone="success"
            />
            <StatCard
              label={statsTranslations("averageScore")}
              value={vendorStats.averageScorePercent}
              format="percent"
              note={averageScoreNote}
              icon={<Gauge aria-hidden="true" className="size-4" />}
              tone="accent"
            />
          </>
        ) : null}
        {showOpenFindingsCard && findingSummary ? (
          <StatCard
            label={statsTranslations("openFindings")}
            value={findingSummary.open}
            note={openFindingsNote}
            icon={<AlertTriangle aria-hidden="true" className="size-4" />}
            tone="warning"
          />
        ) : null}
      </div>

      <VendorsList
        initialResult={{
          vendors: toVendorRows(vendors, canViewFindings),
          findingsByVendor,
          totalCount,
          page: resolvedPage,
          pageSize,
        }}
        initialFilters={{
          query: safeFilters.query,
          tier: safeFilters.tier,
          sort: safeFilters.sort,
          pageSize: safeFilters.pageSize,
        }}
        view={view}
        thresholds={scoringSettings.ragThresholds}
        canViewAssessments={canViewFindings}
      />
    </div>
  );
}
