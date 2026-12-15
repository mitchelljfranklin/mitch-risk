import { type AssessmentFilters } from "@/lib/db/assessments";
import { type ListPageSize } from "@/lib/pagination";
import {
  ASSESSMENT_SORTS,
  ASSESSMENT_STATUS_LABELS,
  type AssessmentSort,
} from "@/lib/schemas/assessment";
import { isValidIsoDateString } from "@/lib/utils";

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
  input: AssessmentFilterInput,
  userId: string,
  options: { canViewVendors?: boolean } = {},
): AssessmentFilters {
  const scope = resolveAssessmentScope(input.scope);
  const canViewVendors = options.canViewVendors ?? true;
  return {
    query: input.query || undefined,
    status: resolveAssessmentStatus(input.status),
    vendorId: canViewVendors ? input.vendorId || undefined : undefined,
    fromDate: resolveDate(input.from),
    toDate: resolveDate(input.to),
    overdue: scope === "overdue",
    reviewerId: scope === "mine" ? userId : undefined,
    sort: resolveAssessmentSort(input.sort),
  };
}
