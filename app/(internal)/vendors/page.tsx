import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { Building2, Columns2, Plus, Send, Upload } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/page-header";
import { VendorExportButton } from "@/components/vendor-export-button";
import { requirePermission } from "@/lib/auth";
import { PERMISSIONS, hasPermission } from "@/lib/permissions";
import { listVendors } from "@/lib/db/vendors";
import { getOpenFindingsSummaryByVendor } from "@/lib/db/findings";
import { parseVendorListFilters } from "@/lib/schemas/list-filters";
import { parseListView, VENDOR_VIEW_COOKIE } from "@/lib/view-preference";

import { VendorsList } from "./vendors-list";
import { toVendorRows } from "./vendor-rows";

export const dynamic = "force-dynamic";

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
  const safeFilters = parseVendorListFilters({
    query: searchParameters.query,
    tier: searchParameters.tier,
    sort: searchParameters.sort,
    pageSize: searchParameters.pageSize,
    page: searchParameters.page,
  });

  const {
    vendors,
    totalCount,
    page: resolvedPage,
    pageSize,
  } = await listVendors({
    query: safeFilters.query || undefined,
    tier: safeFilters.tier || undefined,
    sort: safeFilters.sort,
    page: safeFilters.page,
    pageSize: safeFilters.pageSize,
  });
  const findingsByVendor = canViewFindings
    ? await getOpenFindingsSummaryByVendor(vendors.map((vendor) => vendor.id))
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
            <VendorExportButton />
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

      <VendorsList
        initialResult={{
          vendors: toVendorRows(vendors),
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
      />
    </div>
  );
}
