import { type AssessmentFilters } from "@/lib/db/assessments";
import { type ListPageSize } from "@/lib/pagination";
import {
  ASSESSMENT_SCOPES,
  ASSESSMENT_SORTS,
  ASSESSMENT_STATUS_LABELS,
  type AssessmentScope,
  type AssessmentSort,
} from "@/lib/schemas/assessment";
import { parseAssessmentFilterInput } from "@/lib/schemas/list-filters";
import { isValidIsoDateString } from "@/lib/utils";

export { ASSESSMENT_SCOPES, type AssessmentScope };

export type AssessmentFilterInput = {
  query?: string;
  status?: string;
  vendorId?: string;
  from?: string;
  to?: string;
  scope?: string;
  sort?: string;
};

export type AssessmentListFilters = {
  query?: string;
  status?: string;
  vendorId?: string;
  from?: string;
  to?: string;
  scope: AssessmentScope;
  sort: AssessmentSort;
  pageSize: ListPageSize;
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

function resolveAssessmentStatus(
  value: string | undefined,
): string | undefined {
  if (value && Object.hasOwn(ASSESSMENT_STATUS_LABELS, value)) {
    return value;
  }
  return undefined;
}

function resolveDate(value: string | undefined): string | undefined {
  if (value && isValidIsoDateString(value)) {
    return value;
  }
  return undefined;
}

export function buildAssessmentFilters(
  input: unknown,
  userId: string,
  options: { canViewVendors?: boolean } = {},
): AssessmentFilters {
  const safeInput = parseAssessmentFilterInput(input);
  const scope = resolveAssessmentScope(safeInput.scope);
  const canViewVendors = options.canViewVendors ?? true;
  return {
    query: safeInput.query,
    status: resolveAssessmentStatus(safeInput.status),
    vendorId: canViewVendors ? safeInput.vendorId : undefined,
    fromDate: resolveDate(safeInput.from),
    toDate: resolveDate(safeInput.to),
    overdue: scope === "overdue",
    reviewerId: scope === "mine" ? userId : undefined,
    sort: resolveAssessmentSort(safeInput.sort),
  };
}
