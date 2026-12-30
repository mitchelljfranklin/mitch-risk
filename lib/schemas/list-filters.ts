import { z } from "zod";

import {
  normalisePage,
  normalisePageSize,
  resolveListPageSize,
  type ListPageSize,
} from "@/lib/pagination";
import {
  ASSESSMENT_SCOPES,
  ASSESSMENT_SORTS,
  ASSESSMENT_STATUSES,
  FINDING_SORTS,
  FINDING_STATUSES,
  type AssessmentScope,
  type AssessmentSort,
  type FindingSort,
} from "@/lib/schemas/assessment";
import { CUSTOMER_RESPONSIBILITY_STATUSES } from "@/lib/schemas/certification";
import { RISK_WEIGHTS } from "@/lib/schemas/template";
import {
  VENDOR_SORTS,
  VENDOR_TIERS,
  type VendorSort,
} from "@/lib/schemas/vendor";
import { isValidIsoDateString } from "@/lib/utils";

export const EMAIL_LOG_STATUSES = ["SENT", "FAILED", "RETRYING"] as const;

export const EMAIL_LOG_TYPES = [
  "INVITE",
  "INVITE-PASSWORD",
  "REMINDER",
  "ESCALATION",
  "SUBMISSION",
  "CLARIFICATION",
  "RESET",
  "EXPIRY",
  "BOARD_PACK",
  "TEST",
] as const;

function asRecord(input: unknown): Record<string, unknown> {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    return {};
  }
  return input as Record<string, unknown>;
}

function boundedText(maxLength: number) {
  return z
    .unknown()
    .optional()
    .transform((value) => {
      if (typeof value !== "string") {
        return "";
      }
      const trimmed = value.trim();
      return trimmed.length > maxLength ? "" : trimmed;
    });
}

function dateOnlyValue() {
  return z
    .unknown()
    .optional()
    .transform((value) => {
      if (typeof value !== "string") {
        return "";
      }
      const trimmed = value.trim();
      if (!trimmed) {
        return "";
      }
      return isValidIsoDateString(trimmed) ? trimmed : "";
    });
}

function pageValue() {
  return z
    .unknown()
    .optional()
    .transform((value) => {
      const numeric =
        typeof value === "number"
          ? value
          : typeof value === "string" && value.trim() !== ""
            ? Number(value)
            : undefined;
      return normalisePage(numeric);
    });
}

function allowListPageSizeValue() {
  return z
    .unknown()
    .optional()
    .transform((value) =>
      resolveListPageSize(
        typeof value === "number" || typeof value === "string"
          ? value
          : undefined,
      ),
    );
}

function apiPageSizeValue(fallback: number, max: number) {
  return z
    .unknown()
    .optional()
    .transform((value) => {
      const numeric =
        typeof value === "number"
          ? value
          : typeof value === "string" && value.trim() !== ""
            ? Number(value)
            : undefined;
      return normalisePageSize(numeric, fallback, max);
    });
}

function choice<T extends string>(allowed: readonly T[], fallback: T) {
  return z
    .unknown()
    .optional()
    .transform((value) => {
      if (
        typeof value === "string" &&
        (allowed as readonly string[]).includes(value)
      ) {
        return value as T;
      }
      return fallback;
    });
}

function booleanFlagValue() {
  return z
    .unknown()
    .optional()
    .transform((value) =>
      value === "true" || value === true ? true : undefined,
    );
}

const ASSESSMENT_FILTER_FIELDS = {
  query: boundedText(200),
  status: choice(["", ...ASSESSMENT_STATUSES] as const, ""),
  vendorId: boundedText(100),
  from: dateOnlyValue(),
  to: dateOnlyValue(),
  scope: choice(ASSESSMENT_SCOPES, "all"),
  sort: choice(ASSESSMENT_SORTS, "created"),
} as const;

type AssessmentFilterShapeOutput = {
  query: string;
  status: string;
  vendorId: string;
  from: string;
  to: string;
  scope: AssessmentScope;
  sort: AssessmentSort;
};

function toAssessmentFilterValues(
  parsed: AssessmentFilterShapeOutput,
): AssessmentFilterValues {
  return {
    query: parsed.query || undefined,
    status: parsed.status || undefined,
    vendorId: parsed.vendorId || undefined,
    from: parsed.from || undefined,
    to: parsed.to || undefined,
    scope: parsed.scope,
    sort: parsed.sort,
  };
}

export type AssessmentFilterValues = {
  query?: string;
  status?: string;
  vendorId?: string;
  from?: string;
  to?: string;
  scope: AssessmentScope;
  sort: AssessmentSort;
};

const assessmentFilterShape = z.object(ASSESSMENT_FILTER_FIELDS);

export function parseAssessmentFilterInput(
  input: unknown,
): AssessmentFilterValues {
  const parsed = assessmentFilterShape.parse(asRecord(input));
  return toAssessmentFilterValues(parsed);
}

const assessmentListFilterShape = z.object({
  ...ASSESSMENT_FILTER_FIELDS,
  pageSize: allowListPageSizeValue(),
  page: pageValue(),
});

export type AssessmentListFilterValues = AssessmentFilterValues & {
  pageSize: ListPageSize;
  page: number;
};

export function parseAssessmentListFilters(
  input: unknown,
): AssessmentListFilterValues {
  const parsed = assessmentListFilterShape.parse(asRecord(input));
  return {
    ...toAssessmentFilterValues(parsed),
    pageSize: parsed.pageSize,
    page: parsed.page,
  };
}

const assessmentApiFilterShape = z.object({
  query: boundedText(200),
  status: choice(["", ...ASSESSMENT_STATUSES] as const, ""),
  vendorId: boundedText(100),
  fromDate: dateOnlyValue(),
  toDate: dateOnlyValue(),
  overdue: booleanFlagValue(),
  page: pageValue(),
  pageSize: apiPageSizeValue(25, 1000),
});

export type AssessmentApiFilterValues = {
  query?: string;
  status?: string;
  vendorId?: string;
  fromDate?: string;
  toDate?: string;
  overdue?: boolean;
  page: number;
  pageSize: number;
};

export function parseAssessmentApiFilters(
  input: unknown,
): AssessmentApiFilterValues {
  const parsed = assessmentApiFilterShape.parse(asRecord(input));
  return {
    query: parsed.query || undefined,
    status: parsed.status || undefined,
    vendorId: parsed.vendorId || undefined,
    fromDate: parsed.fromDate || undefined,
    toDate: parsed.toDate || undefined,
    overdue: parsed.overdue,
    page: parsed.page,
    pageSize: parsed.pageSize,
  };
}

const vendorAssessmentsApiFilterShape = z.object({
  status: choice(["", ...ASSESSMENT_STATUSES] as const, ""),
  page: pageValue(),
  pageSize: apiPageSizeValue(25, 1000),
});

export type VendorAssessmentsApiFilterValues = {
  status?: string;
  page: number;
  pageSize: number;
};

export function parseVendorAssessmentsApiFilters(
  input: unknown,
): VendorAssessmentsApiFilterValues {
  const parsed = vendorAssessmentsApiFilterShape.parse(asRecord(input));
  return {
    status: parsed.status || undefined,
    page: parsed.page,
    pageSize: parsed.pageSize,
  };
}

const VENDOR_SORT_VALUES = Object.keys(VENDOR_SORTS) as VendorSort[];

const vendorApiFilterShape = z.object({
  query: boundedText(200),
  tier: choice(["", ...VENDOR_TIERS] as const, ""),
  tag: boundedText(100),
  externalId: boundedText(200),
  sort: choice(VENDOR_SORT_VALUES, "name"),
  page: pageValue(),
  pageSize: apiPageSizeValue(25, 1000),
});

export type VendorApiFilterValues = {
  query?: string;
  tier?: string;
  tag?: string;
  externalId?: string;
  sort: VendorSort;
  page: number;
  pageSize: number;
};

export function parseVendorApiFilters(input: unknown): VendorApiFilterValues {
  const parsed = vendorApiFilterShape.parse(asRecord(input));
  return {
    query: parsed.query || undefined,
    tier: parsed.tier || undefined,
    tag: parsed.tag || undefined,
    externalId: parsed.externalId || undefined,
    sort: parsed.sort,
    page: parsed.page,
    pageSize: parsed.pageSize,
  };
}

const findingsApiFilterShape = z.object({
  status: choice(["", ...FINDING_STATUSES] as const, ""),
  severity: choice(["", ...RISK_WEIGHTS] as const, ""),
  vendorId: boundedText(100),
  sort: choice(FINDING_SORTS, "priority"),
  page: pageValue(),
  pageSize: apiPageSizeValue(20, 100),
});

export type FindingsApiFilterValues = {
  status?: string;
  severity?: string;
  vendorId?: string;
  sort: FindingSort;
  page: number;
  pageSize: number;
};

export function parseFindingsApiFilters(
  input: unknown,
): FindingsApiFilterValues {
  const parsed = findingsApiFilterShape.parse(asRecord(input));
  return {
    status: parsed.status || undefined,
    severity: parsed.severity || undefined,
    vendorId: parsed.vendorId || undefined,
    sort: parsed.sort,
    page: parsed.page,
    pageSize: parsed.pageSize,
  };
}

const vendorListFilterShape = z.object({
  query: boundedText(200),
  tier: choice(["", ...VENDOR_TIERS] as const, ""),
  sort: choice(VENDOR_SORT_VALUES, "name"),
  pageSize: allowListPageSizeValue(),
  page: pageValue(),
});

export type VendorListFilterValues = {
  query: string;
  tier: string;
  sort: VendorSort;
  pageSize: ListPageSize;
  page: number;
};

export function parseVendorListFilters(input: unknown): VendorListFilterValues {
  const parsed = vendorListFilterShape.parse(asRecord(input));
  return {
    query: parsed.query,
    tier: parsed.tier,
    sort: parsed.sort,
    pageSize: parsed.pageSize,
    page: parsed.page,
  };
}

const auditLogFilterShape = z.object({
  action: boundedText(100),
  userId: boundedText(100),
  fromDate: dateOnlyValue(),
  toDate: dateOnlyValue(),
  page: pageValue(),
  pageSize: allowListPageSizeValue(),
});

export type AuditLogFilterInput = z.infer<typeof auditLogFilterShape>;

export function parseAuditLogFilters(input: unknown): AuditLogFilterInput {
  return auditLogFilterShape.parse(asRecord(input));
}

const auditLogApiFilterShape = z.object({
  action: boundedText(100),
  userId: boundedText(100),
  fromDate: dateOnlyValue(),
  toDate: dateOnlyValue(),
  page: pageValue(),
  pageSize: apiPageSizeValue(10, 100),
});

export type AuditLogApiFilterInput = z.infer<typeof auditLogApiFilterShape>;

export function parseAuditLogApiFilters(
  input: unknown,
): AuditLogApiFilterInput {
  return auditLogApiFilterShape.parse(asRecord(input));
}

const emailLogFilterShape = z.object({
  status: choice(["", ...EMAIL_LOG_STATUSES] as const, ""),
  type: choice(["", ...EMAIL_LOG_TYPES] as const, ""),
  recipient: boundedText(200),
  fromDate: dateOnlyValue(),
  toDate: dateOnlyValue(),
  page: pageValue(),
  pageSize: allowListPageSizeValue(),
});

export type EmailLogFilterInput = z.infer<typeof emailLogFilterShape>;

export function parseEmailLogFilters(input: unknown): EmailLogFilterInput {
  return emailLogFilterShape.parse(asRecord(input));
}

const registerFiltersShape = z.object({
  status: choice(["", ...FINDING_STATUSES] as const, ""),
  severity: choice(["", ...RISK_WEIGHTS] as const, ""),
  vendorId: boundedText(100),
  sort: choice(FINDING_SORTS, "priority"),
  responsibility: choice(["", "1"] as const, ""),
  responsibilityStatus: choice(
    ["", ...CUSTOMER_RESPONSIBILITY_STATUSES] as const,
    "",
  ),
});

export type RegisterFilters = {
  status: string;
  severity: string;
  vendorId: string;
  sort: FindingSort;
  responsibility: string;
  responsibilityStatus: string;
};

export function parseRegisterFilters(input: unknown): RegisterFilters {
  const parsed = registerFiltersShape.parse(asRecord(input));
  if (parsed.responsibility !== "1") {
    return { ...parsed, responsibilityStatus: "" };
  }
  return parsed;
}
