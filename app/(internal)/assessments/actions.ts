"use server";

import { requirePermission } from "@/lib/auth";
import { buildAssessmentFilters } from "@/lib/assessment-filters";
import {
  getAssessmentProgressByIds,
  listAssessments,
} from "@/lib/db/assessments";
import { PERMISSIONS, hasPermission } from "@/lib/permissions";
import { parseAssessmentListFilters } from "@/lib/schemas/list-filters";

import { toAssessmentRows } from "./assessment-rows";

export async function fetchAssessmentRowsAction(input: unknown) {
  const user = await requirePermission(PERMISSIONS.ASSESSMENTS_VIEW);
  const canViewVendors = hasPermission(
    user.permissions,
    PERMISSIONS.VENDORS_VIEW,
  );
  const safeInput = parseAssessmentListFilters(input);
  const filters = buildAssessmentFilters(safeInput, user.id, {
    canViewVendors,
  });
  const { assessments, totalCount, page, pageSize } = await listAssessments({
    ...filters,
    page: safeInput.page,
    pageSize: safeInput.pageSize,
  });
  const progressByAssessment = await getAssessmentProgressByIds(
    assessments.map((assessment) => assessment.id),
  );

  return {
    rows: toAssessmentRows(assessments, progressByAssessment, {
      includeVendorTier: canViewVendors,
    }),
    totalCount,
    page,
    pageSize,
  };
}
