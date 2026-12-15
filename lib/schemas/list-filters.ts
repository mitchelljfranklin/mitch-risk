import { z } from "zod";

import { normalisePage, resolveListPageSize } from "@/lib/pagination";
import {
  FINDING_SORTS,
  FINDING_STATUSES,
  type FindingSort,
} from "@/lib/schemas/assessment";
import { CUSTOMER_RESPONSIBILITY_STATUSES } from "@/lib/schemas/certification";
import { RISK_WEIGHTS } from "@/lib/schemas/template";
import { isValidIsoDateString } from "@/lib/utils";

export const EMAIL_LOG_STATUSES = ["SENT", "FAILED"] as const;

export const EMAIL_LOG_TYPES = [
  "INVITE",
  "INVITE-PASSWORD",
  "REMINDER",
  "ESCALATION",
  "SUBMISSION",
  "CLARIFICATION",
  "RESET",
  "EXPIRY",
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
