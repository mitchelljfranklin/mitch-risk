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
import { resolveListPageSize } from "@/lib/pagination";
import {
  VENDOR_SORTS,
  VENDOR_TIERS,
  type VendorSort,
} from "@/lib/schemas/vendor";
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
  const requestedSort = searchParameters.sort;
  const sort: VendorSort =
    requestedSort && Object.hasOwn(VENDOR_SORTS, requestedSort)
      ? (requestedSort as VendorSort)
      : "name";
  const requestedTier = searchParameters.tier ?? "";
  const tier = (VENDOR_TIERS as readonly string[]).includes(requestedTier)
    ? requestedTier
    : "";
  const requestedPage = searchParameters.page
    ? Number.parseInt(searchParameters.page, 10)
    : 1;
  const page =
    Number.isFinite(requestedPage) && requestedPage > 0 ? requestedPage : 1;
  const listPageSize = resolveListPageSize(searchParameters.pageSize);

  const {
    vendors,
    totalCount,
    page: resolvedPage,
    pageSize,
  } = await listVendors({
    query: searchParameters.query,
    tier: tier || undefined,
    sort,
    page,
    pageSize: listPageSize,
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
          query: searchParameters.query ?? "",
          tier,
          sort,
          pageSize: listPageSize,
        }}
        view={view}
      />
    </div>
  );
}
