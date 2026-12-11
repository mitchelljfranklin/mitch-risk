"use server";

import { requirePermission } from "@/lib/auth";
import {
  buildAssessmentFilters,
  type AssessmentScope,
} from "@/lib/assessment-filters";
import {
  getAssessmentProgressByIds,
  listAssessments,
} from "@/lib/db/assessments";
import { PERMISSIONS } from "@/lib/permissions";
import { type AssessmentSort } from "@/lib/schemas/assessment";

import { toAssessmentRows } from "./assessment-rows";

export type AssessmentListFilters = {
  query?: string;
  status?: string;
  vendorId?: string;
  from?: string;
  to?: string;
  scope: AssessmentScope;
  sort: AssessmentSort;
};

export async function fetchAssessmentRowsAction(
  input: AssessmentListFilters & { page?: number },
) {
  const user = await requirePermission(PERMISSIONS.ASSESSMENTS_VIEW);
  const filters = buildAssessmentFilters(input, user.id);
  const { assessments, totalCount, page, pageSize } = await listAssessments({
    ...filters,
    page: input.page,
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
