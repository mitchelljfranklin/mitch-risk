"use server";

import { requirePermission } from "@/lib/auth";
import { getOpenFindingsSummaryByVendor } from "@/lib/db/findings";
import { listVendors } from "@/lib/db/vendors";
import { PERMISSIONS, hasPermission } from "@/lib/permissions";
import {
  VENDOR_SORTS,
  VENDOR_TIERS,
  type VendorSort,
} from "@/lib/schemas/vendor";

import { toVendorRows } from "./vendor-rows";

export type VendorListFilters = {
  query: string;
  tier: string;
  sort: VendorSort;
};

export async function fetchVendorsAction(
  input: VendorListFilters & { page?: number },
) {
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
