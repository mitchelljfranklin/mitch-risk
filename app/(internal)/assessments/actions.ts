"use server";

import { requirePermission } from "@/lib/auth";
import {
  buildAssessmentFilters,
  type AssessmentListFilters,
} from "@/lib/assessment-filters";
import {
  getAssessmentProgressByIds,
  listAssessments,
} from "@/lib/db/assessments";
import { resolveListPageSize } from "@/lib/pagination";
import { PERMISSIONS } from "@/lib/permissions";

import { toAssessmentRows } from "./assessment-rows";

export async function fetchAssessmentRowsAction(
  input: AssessmentListFilters & { page?: number },
) {
  const user = await requirePermission(PERMISSIONS.ASSESSMENTS_VIEW);
  const filters = buildAssessmentFilters(input, user.id);
  const { assessments, totalCount, page, pageSize } = await listAssessments({
    ...filters,
    page: input.page,
    pageSize: resolveListPageSize(input.pageSize),
  });
  const progressByAssessment = await getAssessmentProgressByIds(
    assessments.map((assessment) => assessment.id),
  );

  return {
    rows: toAssessmentRows(assessments, progressByAssessment),
    totalCount,
    page,
    pageSize,
  };
}
