"use server";

import { requirePermission } from "@/lib/auth";
import { getOpenFindingsSummaryByVendor } from "@/lib/db/findings";
import { listVendors } from "@/lib/db/vendors";
import { type ListPageSize } from "@/lib/pagination";
import { PERMISSIONS, hasPermission } from "@/lib/permissions";
import { parseVendorListFilters } from "@/lib/schemas/list-filters";
import { type VendorSort, vendorSortAllowed } from "@/lib/schemas/vendor";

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
  input: unknown,
): Promise<VendorListResult> {
  const user = await requirePermission(PERMISSIONS.VENDORS_VIEW);
  const safeInput = parseVendorListFilters(input);
  const canViewAssessments = hasPermission(
    user.permissions,
    PERMISSIONS.ASSESSMENTS_VIEW,
  );
  const sort = vendorSortAllowed(safeInput.sort, canViewAssessments);
  const { vendors, totalCount, page, pageSize } = await listVendors({
    query: safeInput.query || undefined,
    tier: safeInput.tier || undefined,
    sort,
    page: safeInput.page,
    pageSize: safeInput.pageSize,
  });
  const findingsByVendor = canViewAssessments
    ? await getOpenFindingsSummaryByVendor(vendors.map((vendor) => vendor.id))
    : {};

  return {
    vendors: toVendorRows(vendors, canViewAssessments),
    findingsByVendor,
    totalCount,
    page,
    pageSize,
  };
}
