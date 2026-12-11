"use server";

import { requirePermission } from "@/lib/auth";
import { getOpenFindingsSummaryByVendor } from "@/lib/db/findings";
import { listVendors } from "@/lib/db/vendors";
import { type ListPageSize, resolveListPageSize } from "@/lib/pagination";
import { PERMISSIONS, hasPermission } from "@/lib/permissions";
import {
  VENDOR_SORTS,
  VENDOR_TIERS,
  type VendorSort,
} from "@/lib/schemas/vendor";

import {
  type VendorFindings,
  type VendorRow,
  toVendorRows,
} from "./vendor-rows";

export type VendorListQuery = {
  query: string;
  tier: string;
  sort: VendorSort;
  pageSize: ListPageSize;
};

export type VendorListResult = {
  vendors: VendorRow[];
  findingsByVendor: Record<string, VendorFindings>;
  totalCount: number;
  page: number;
  pageSize: number;
};

export async function fetchVendorsAction(
  input: VendorListQuery & { page?: number },
): Promise<VendorListResult> {
  const user = await requirePermission(PERMISSIONS.VENDORS_VIEW);
  const tier = (VENDOR_TIERS as readonly string[]).includes(input.tier)
    ? input.tier
    : undefined;
  const sort: VendorSort = Object.hasOwn(VENDOR_SORTS, input.sort)
    ? input.sort
    : "name";
  const { vendors, totalCount, page, pageSize } = await listVendors({
    query: input.query || undefined,
    tier,
    sort,
    page: input.page,
    pageSize: resolveListPageSize(input.pageSize),
  });
  const findingsByVendor = hasPermission(
    user.permissions,
    PERMISSIONS.ASSESSMENTS_VIEW,
  )
    ? await getOpenFindingsSummaryByVendor(vendors.map((vendor) => vendor.id))
    : {};

  return {
    vendors: toVendorRows(vendors),
    findingsByVendor,
    totalCount,
    page,
    pageSize,
  };
}
