"use server";

import { requirePermission } from "@/lib/auth";
import { PERMISSIONS, hasPermission } from "@/lib/permissions";
import { normalisePage } from "@/lib/pagination";
import { parseRegisterFilters } from "@/lib/schemas/list-filters";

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
  const safeFilters = parseRegisterFilters(filters);
  const safePage = normalisePage(page);

  if (!hasPermission(user.permissions, PERMISSIONS.VENDORS_VIEW)) {
    return loadRegisterList(
      {
        ...safeFilters,
        responsibility: "",
        responsibilityStatus: "",
        vendorId: "",
      },
      safePage,
    );
  }

  return loadRegisterList(safeFilters, safePage);
}
