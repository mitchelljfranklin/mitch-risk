import {
  ASSESSMENT_SORTS,
  type AssessmentFilters,
  type AssessmentSort,
} from "@/lib/db/assessments";

export const ASSESSMENT_SCOPES = ["all", "mine", "overdue"] as const;

export type AssessmentScope = (typeof ASSESSMENT_SCOPES)[number];

export type AssessmentFilterInput = {
  query?: string;
  status?: string;
  vendorId?: string;
  from?: string;
  to?: string;
  scope?: string;
  sort?: string;
};

export function resolveAssessmentScope(
  scope: string | undefined,
  overdue?: string | boolean,
): AssessmentScope {
  if (scope === "mine" || scope === "overdue" || scope === "all") {
    return scope;
  }
  if (overdue === "1" || overdue === "on" || overdue === true) {
    return "overdue";
  }
  return "all";
}

export function resolveAssessmentSort(
  value: string | undefined,
): AssessmentSort {
  if (ASSESSMENT_SORTS.includes(value as AssessmentSort)) {
    return value as AssessmentSort;
  }
  return "created";
}

export function buildAssessmentFilters(
  input: AssessmentFilterInput,
  userId: string,
): AssessmentFilters {
  const scope = resolveAssessmentScope(input.scope);
  return {
    query: input.query || undefined,
    status: input.status || undefined,
    vendorId: input.vendorId || undefined,
    fromDate: input.from || undefined,
    toDate: input.to || undefined,
    overdue: scope === "overdue",
    reviewerId: scope === "mine" ? userId : undefined,
    sort: resolveAssessmentSort(input.sort),
  };
}
