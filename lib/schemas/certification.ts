import { z } from "zod";

import { addUtcDays, utcDayStartOf } from "@/lib/calendar-dates";
import { isValidIsoDateString } from "@/lib/utils";

const optionalIsoDate = z
  .string()
  .optional()
  .refine(
    (value) =>
      value === undefined || value === "" || isValidIsoDateString(value),
    {
      message: "Enter a valid date",
    },
  );

export const certificationSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Certification name is required")
    .max(200, "Certification name is too long"),
  issuer: z.string().trim().max(200, "Issuer is too long").optional(),
  issuedDate: optionalIsoDate,
  expiresDate: z
    .string()
    .min(1, "Expiry date is required")
    .refine((value) => isValidIsoDateString(value), {
      message: "Enter a valid date",
    }),
  notes: z.string().trim().max(5000, "Notes are too long").optional(),
  frameworkName: z
    .string()
    .trim()
    .max(200, "Framework name is too long")
    .optional(),
});

export type CertificationInput = z.infer<typeof certificationSchema>;

export type CertificationStatus = "valid" | "expiring" | "expired";

const CERTIFICATION_EXPIRING_DAYS = 30;

export function certificationStatus(
  expiresDate: Date | string,
  now: Date = new Date(),
): CertificationStatus {
  const expiry =
    expiresDate instanceof Date ? expiresDate : new Date(expiresDate);
  const today = utcDayStartOf(now);
  const expiryDay = utcDayStartOf(expiry);
  if (expiryDay.getTime() < today.getTime()) {
    return "expired";
  }
  const threshold = addUtcDays(today, CERTIFICATION_EXPIRING_DAYS);
  return expiryDay.getTime() <= threshold.getTime() ? "expiring" : "valid";
}

export const CERTIFICATION_STATUS_LABELS: Record<CertificationStatus, string> =
  {
    valid: "Valid",
    expiring: "Expiring soon",
    expired: "Expired",
  };

export const CERTIFICATION_STATUS_STYLES: Record<CertificationStatus, string> =
  {
    valid: "bg-success/10 text-success-text",
    expiring: "bg-warning/10 text-warning-text",
    expired: "bg-destructive/10 text-destructive-text",
  };

export const CUSTOMER_RESPONSIBILITY_NOTES_MAX_LENGTH = 5000;
export const customerResponsibilityNotesSchema = z
  .string()
  .trim()
  .max(CUSTOMER_RESPONSIBILITY_NOTES_MAX_LENGTH);

export type CustomerResponsibilityStatus =
  "PENDING" | "IN_PROGRESS" | "COMPLETED" | "NOT_APPLICABLE";

export const CUSTOMER_RESPONSIBILITY_STATUSES = [
  "PENDING",
  "IN_PROGRESS",
  "COMPLETED",
  "NOT_APPLICABLE",
] as const satisfies readonly CustomerResponsibilityStatus[];

export const CUSTOMER_RESPONSIBILITY_STATUS_LABELS: Record<
  CustomerResponsibilityStatus,
  string
> = {
  PENDING: "Pending",
  IN_PROGRESS: "In Progress",
  COMPLETED: "Completed",
  NOT_APPLICABLE: "N/A",
};

export const CUSTOMER_RESPONSIBILITY_STATUS_STYLES: Record<
  CustomerResponsibilityStatus,
  string
> = {
  PENDING: "bg-warning/10 text-warning-text",
  IN_PROGRESS: "bg-primary/10 text-primary-text",
  COMPLETED: "bg-success/10 text-success-text",
  NOT_APPLICABLE: "bg-muted text-muted-foreground",
};
