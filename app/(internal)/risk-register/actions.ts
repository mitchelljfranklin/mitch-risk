"use server";

import { requirePermission } from "@/lib/auth";
import { PERMISSIONS, hasPermission } from "@/lib/permissions";

import {
  loadRegisterList,
  type RegisterFilters,
  type RegisterResult,
} from "./register-data";

export async function fetchRegisterListAction(
  filters: RegisterFilters,
  page: number,
): Promise<RegisterResult> {
  const user = await requirePermission(PERMISSIONS.ASSESSMENTS_VIEW);

  if (!hasPermission(user.permissions, PERMISSIONS.VENDORS_VIEW)) {
    return loadRegisterList(
      { ...filters, responsibility: "", vendorId: "" },
      page,
    );
  }

  return loadRegisterList(filters, page);
}
